import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  resolve4: vi.fn(),
  request: vi.fn(),
  destroy: vi.fn(),
  end: vi.fn(),
}));
vi.mock("node:dns/promises", () => ({
  Resolver: class {
    resolve4 = mocks.resolve4;
    cancel = vi.fn();
  },
}));
vi.mock("node:https", () => ({ request: mocks.request }));
import { sendWebhook } from "@/lib/webhook-transport";

describe("webhook HTTPS wire options", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolve4.mockResolvedValue(["8.8.8.8"]);
    mocks.request.mockImplementation((_opts, callback) => {
      callback({ statusCode: 302, destroy: mocks.destroy });
      return { once: vi.fn(), end: mocks.end };
    });
  });
  it("pins DNS to the TLS socket, preserves certificate hostname and never follows redirects", async () => {
    const raw = "https://hooks.example.com/path?token=abc",
      body = '{"sample":true}';
    expect(await sendWebhook(raw, "secret", "delivery", "webhook.test", body)).toBe(302);
    expect(mocks.request).toHaveBeenCalledTimes(1);
    const opts = mocks.request.mock.calls[0][0];
    expect(opts).toMatchObject({
      hostname: "hooks.example.com",
      servername: "hooks.example.com",
      protocol: "https:",
      port: 443,
      family: 4,
      agent: false,
      path: "/path?token=abc",
      method: "POST",
    });
    const cb = vi.fn();
    opts.lookup("hooks.example.com", { family: 4 }, cb);
    expect(cb).toHaveBeenCalledWith(null, "8.8.8.8", 4);
    expect(opts.headers["X-LeadLoop-Delivery"]).toBe("delivery");
    expect(mocks.end).toHaveBeenCalledWith(body);
    expect(mocks.destroy).toHaveBeenCalledOnce();
  });
  it("makes no HTTPS connection when the DNS result is unsafe", async () => {
    mocks.resolve4.mockResolvedValue(["8.8.8.8", "127.0.0.1"]);
    await expect(
      sendWebhook("https://hooks.example.com/path", "secret", "id", "webhook.test", "{}"),
    ).rejects.toThrow();
    expect(mocks.request).not.toHaveBeenCalled();
  });
});
