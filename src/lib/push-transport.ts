import { createCipheriv, createDecipheriv, createHash, randomBytes, createECDH } from "node:crypto";
import { request } from "node:https";
import { generateRequestDetails, type PushSubscription } from "web-push";
import { z } from "zod";
import { resolveWebhookAddress } from "@/lib/webhook-transport";
import { ApiError } from "@/lib/api-error";

export function parsePushEndpoint(raw: string) {
  const url = new URL(raw);
  const host = url.hostname;
  const allowed =
    host === "fcm.googleapis.com" ||
    host === "updates.push.services.mozilla.com" ||
    host === "web.push.apple.com" ||
    /^wns[0-9]+-[a-z0-9-]+\.notify\.windows\.com$/.test(host);
  if (
    !allowed ||
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    url.pathname === "/" ||
    raw.length > 2048
  )
    throw Error("Unsupported push endpoint");
  return url;
}
function canonicalKey(input: string, bytes: number) {
  return (
    /^[A-Za-z0-9_-]+$/.test(input) &&
    Buffer.from(input, "base64url").length === bytes &&
    Buffer.from(input, "base64url").toString("base64url") === input
  );
}
export const endpointSchema = z
  .string()
  .max(2048)
  .refine((s) => {
    try {
      parsePushEndpoint(s);
      return true;
    } catch {
      return false;
    }
  }, "Unsupported browser push endpoint");
export const subscriptionSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({
    p256dh: z
      .string()
      .refine(
        (s) => canonicalKey(s, 65) && Buffer.from(s, "base64url")[0] === 4,
        "Invalid push key",
      ),
    auth: z.string().refine((s) => canonicalKey(s, 16), "Invalid push auth secret"),
  }),
});
function validVapidSubject(subject: string) {
  if (/^mailto:[^\s@]+@[^\s@]+$/.test(subject)) return true;
  // RFC VAPID also accepts an HTTPS contact URL. This avoids inventing an
  // administrator email when the project's public HTTPS site is its contact.
  try {
    const url = new URL(subject);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.hash &&
      !url.search &&
      !url.port &&
      url.hostname.includes(".") &&
      url.hostname !== "localhost"
    );
  } catch {
    return false;
  }
}
export function pushConfig() {
  const publicKey = process.env.PUSH_VAPID_PUBLIC_KEY ?? "",
    privateKey = process.env.PUSH_VAPID_PRIVATE_KEY ?? "",
    subject = process.env.PUSH_VAPID_SUBJECT ?? "",
    raw = process.env.PUSH_SUBSCRIPTION_KEY ?? "";
  if (
    !canonicalKey(publicKey, 65) ||
    !canonicalKey(privateKey, 32) ||
    !validVapidSubject(subject) ||
    !/^[A-Za-z0-9+/]{43}=$/.test(raw)
  )
    return null;
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) return null;
  try {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(privateKey, "base64url"));
    if (ecdh.getPublicKey().toString("base64url") !== publicKey) return null;
  } catch {
    return null;
  }
  return { publicKey, privateKey, subject, key };
}
export function endpointHash(endpoint: string) {
  return createHash("sha256").update(parsePushEndpoint(endpoint).href).digest("hex");
}
export function sealSubscription(subscription: PushSubscription, context: string, key: Buffer) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(JSON.stringify(subscription), "utf8"), cipher.final()]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    body.toString("base64url"),
  ].join(".");
}
export function openSubscription(encoded: string, context: string, key: Buffer) {
  const [iv, tag, body, ...extra] = encoded.split(".");
  if (!iv || !tag || !body || extra.length) throw Error("Invalid push ciphertext");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return subscriptionSchema.parse(
    JSON.parse(
      Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString(
        "utf8",
      ),
    ),
  );
}
export function buildPushRequest(
  subscription: PushSubscription,
  config: NonNullable<ReturnType<typeof pushConfig>>,
) {
  return generateRequestDetails(subscription, JSON.stringify({ type: "follow-up" }), {
    vapidDetails: {
      subject: config.subject,
      publicKey: config.publicKey,
      privateKey: config.privateKey,
    },
    TTL: 900,
    urgency: "normal",
  });
}
export type PushSender = (subscription: PushSubscription) => Promise<number>;
/** Standard web-push encryption/VAPID from library; pin validated IPv4 to TLS
 * connection. Never follow redirects or send a customer record in a push. */
export const sendReminder: PushSender = async (subscription) => {
  const config = pushConfig();
  if (!config)
    throw new ApiError(503, "PUSH_NOT_CONFIGURED", "Push notifications are not configured");
  const url = parsePushEndpoint(subscription.endpoint),
    address = await resolveWebhookAddress(url);
  const details = buildPushRequest(subscription, config);
  return new Promise((resolve, reject) => {
    const req = request(
      {
        protocol: "https:",
        hostname: url.hostname,
        port: 443,
        path: url.pathname + url.search,
        method: "POST",
        servername: url.hostname,
        agent: false,
        family: 4,
        lookup: (_host, _options, cb) => cb(null, address, 4),
        headers: details.headers,
        signal: AbortSignal.timeout(3500),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        res.destroy();
        resolve(status);
      },
    );
    req.once("error", reject);
    req.end(details.body);
  });
};
