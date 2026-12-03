import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import {
  isPublicWebhookIPv4,
  openWebhook,
  parseWebhookUrl,
  resolveWebhookAddress,
  sealWebhook,
  webhookContext,
  webhookHeaders,
  webhookRetry,
  webhooksConfigured,
} from "@/lib/webhook-transport";

afterEach(() => vi.unstubAllEnvs());
describe("secure webhook transport", () => {
  it("requires a dedicated canonical 256-bit key and binds ciphertext to endpoint context", () => {
    vi.stubEnv("WEBHOOK_ENCRYPTION_KEY", "invalid");
    expect(webhooksConfigured()).toBe(false);
    expect(() => sealWebhook("secret", "context")).toThrow();
    vi.stubEnv("WEBHOOK_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    const context = webhookContext("tenant-a", "endpoint", "url"),
      value = "https://hooks.example.com/private?token=hidden";
    const encrypted = sealWebhook(value, context);
    expect(encrypted).not.toContain("private");
    expect(sealWebhook(value, context)).not.toBe(encrypted);
    expect(openWebhook(encrypted, context)).toBe(value);
    expect(() => openWebhook(encrypted, webhookContext("tenant-b", "endpoint", "url"))).toThrow();
    expect(() =>
      openWebhook(encrypted, webhookContext("tenant-a", "endpoint", "secret")),
    ).toThrow();
    const parts = encrypted.split(".");
    parts[2] = Buffer.alloc(16, 0).toString("base64url");
    expect(() => openWebhook(parts.join("."), context)).toThrow();
  });
  it("rejects non-HTTPS, IP literals, nonstandard ports, credentials and internal hostnames", () => {
    for (const url of [
      "http://example.com",
      "https://127.0.0.1",
      "https://2130706433",
      "https://0x7f000001",
      "https://[::1]",
      "https://[::ffff:127.0.0.1]",
      "https://localhost",
      "https://metadata.google.internal",
      "https://a.local",
      "https://example.com:8443",
      "https://user:pass@example.com",
      "https://example.com/#x",
      "https://example.com.",
    ])
      expect(() => parseWebhookUrl(url), url).toThrow();
    expect(parseWebhookUrl("https://hooks.example.com/token?key=sensitive").hostname).toBe(
      "hooks.example.com",
    );
  });
  it("rejects non-global DNS answers, including mixed public/private records and known cloud services", async () => {
    for (const address of [
      "0.0.0.0",
      "10.0.0.1",
      "100.64.0.1",
      "127.0.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "192.168.0.1",
      "192.0.2.1",
      "192.88.99.1",
      "198.18.0.1",
      "198.51.100.1",
      "203.0.113.1",
      "224.0.0.1",
      "240.0.0.1",
      "168.63.129.16",
      "::ffff:8.8.8.8",
    ])
      expect(isPublicWebhookIPv4(address), address).toBe(false);
    const url = parseWebhookUrl("https://hooks.example.com/abc");
    expect(await resolveWebhookAddress(url, async () => ["8.8.8.8", "1.1.1.1"])).toBe("8.8.8.8");
    await expect(
      resolveWebhookAddress(url, async () => ["8.8.8.8", "127.0.0.1"]),
    ).rejects.toThrow();
    await expect(resolveWebhookAddress(url, async () => [])).rejects.toThrow();
  });
  it("signs the exact body and stable delivery ID with a fresh timestamp", () => {
    const body = '{"event":"lead.created","id":"abc"}',
      secret = "test-secret",
      now = 1700000000000;
    const h = webhookHeaders(secret, "abc", "lead.created", body, now);
    expect(h["X-LeadLoop-Delivery"]).toBe("abc");
    expect(h["X-LeadLoop-Timestamp"]).toBe("1700000000");
    expect(h["X-LeadLoop-Signature"]).toBe(
      "sha256=" +
        createHmac("sha256", secret)
          .update("1700000000." + body)
          .digest("hex"),
    );
    expect(h["Content-Length"]).toBe(String(Buffer.byteLength(body)));
  });
  it("retries only transient failure types and stops at three attempts", () => {
    for (const status of [null, 408, 429, 500, 503])
      expect(webhookRetry(1, status).status).toBe("PENDING");
    for (const status of [301, 302, 400, 401, 404])
      expect(webhookRetry(1, status).status).toBe("FAILED");
    expect(webhookRetry(3, 503).status).toBe("FAILED");
    expect(webhookRetry(2, null).delay).toBe(120000);
  });
});
