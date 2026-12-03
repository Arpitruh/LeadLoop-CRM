import { describe, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";
import { createECDH } from "node:crypto";
import {
  buildPushRequest,
  endpointHash,
  openSubscription,
  parsePushEndpoint,
  pushConfig,
  sealSubscription,
  subscriptionSchema,
} from "@/lib/push-transport";
import manifest from "@/app/manifest";
const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/test-browser-device",
  keys: {
    p256dh: ecdh.getPublicKey().toString("base64url"),
    auth: Buffer.alloc(16, 1).toString("base64url"),
  },
};
describe("mobile PWA and push transport", () => {
  it("publishes installable standalone metadata and authenticated shortcuts", () => {
    expect(manifest()).toMatchObject({
      name: "LeadLoop CRM",
      start_url: "/dashboard",
      scope: "/",
      display: "standalone",
    });
    expect(manifest().icons?.map((i) => i.sizes)).toEqual(["192x192", "512x512", "512x512"]);
    expect(manifest().shortcuts?.map((s) => s.url)).toEqual(["/leads/new", "/tasks"]);
  });
  it("permits only known HTTPS push service endpoints", () => {
    for (const endpoint of [
      subscription.endpoint,
      "https://updates.push.services.mozilla.com/wpush/v2/test",
      "https://web.push.apple.com/test",
    ])
      expect(parsePushEndpoint(endpoint).protocol).toBe("https:");
    for (const endpoint of [
      "http://fcm.googleapis.com/test",
      "https://127.0.0.1/test",
      "https://fcm.googleapis.com.attacker.test/test",
      "https://fcm.googleapis.com:444/test",
      "https://user@fcm.googleapis.com/test",
      "https://fcm.googleapis.com/test#fragment",
      "https://fcm.googleapis.com/",
    ])
      expect(() => parsePushEndpoint(endpoint)).toThrow();
    expect(subscriptionSchema.safeParse(subscription).success).toBe(true);
    expect(
      subscriptionSchema.safeParse({
        ...subscription,
        keys: { ...subscription.keys, auth: "invalid" },
      }).success,
    ).toBe(false);
  });
  it("encrypts subscriptions with authenticated device/session context", () => {
    const key = Buffer.alloc(32, 7),
      hash = endpointHash(subscription.endpoint);
    const encrypted = sealSubscription(subscription, hash + ":session-a", key);
    expect(encrypted).not.toContain(subscription.endpoint);
    expect(encrypted).not.toContain(subscription.keys.auth);
    expect(openSubscription(encrypted, hash + ":session-a", key)).toEqual(subscription);
    expect(() => openSubscription(encrypted, hash + ":session-b", key)).toThrow();
    expect(() => openSubscription(encrypted, hash + ":session-a", Buffer.alloc(32, 8))).toThrow();
  });
  it("fails closed when VAPID keys are missing or mismatched", () => {
    const keys = generateVAPIDKeys();
    vi.stubEnv("PUSH_VAPID_PUBLIC_KEY", keys.publicKey);
    vi.stubEnv("PUSH_VAPID_PRIVATE_KEY", keys.privateKey);
    vi.stubEnv("PUSH_VAPID_SUBJECT", "mailto:admin@example.test");
    vi.stubEnv("PUSH_SUBSCRIPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    try {
      const config = pushConfig()!;
      expect(config.publicKey).toBe(keys.publicKey);
      vi.stubEnv("PUSH_VAPID_SUBJECT", "https://leadloop-crm-staging.vercel.app");
      expect(pushConfig()?.subject).toBe("https://leadloop-crm-staging.vercel.app");
      vi.stubEnv("PUSH_VAPID_SUBJECT", "http://localhost");
      expect(pushConfig()).toBeNull();
      vi.stubEnv("PUSH_VAPID_SUBJECT", "mailto:admin@example.test");
      const wire = buildPushRequest(subscription, config);
      expect(wire.headers).toMatchObject({ TTL: 900, "Content-Encoding": "aes128gcm" });
      expect(wire.headers.Authorization).toMatch(/^vapid /i);
      expect(wire.body?.toString()).not.toContain("follow-up");
      vi.stubEnv("PUSH_VAPID_PRIVATE_KEY", generateVAPIDKeys().privateKey);
      expect(pushConfig()).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
