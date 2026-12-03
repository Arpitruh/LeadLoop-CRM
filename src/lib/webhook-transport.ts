import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";
import { signPayload } from "@/lib/signature";
import { ApiError } from "@/lib/api-error";

export const webhookEvents = ["lead.created", "lead.stage_changed", "lead.archived"] as const;
export const maxWebhookAttempts = 3;
function encryptionKey() {
  const raw = process.env.WEBHOOK_ENCRYPTION_KEY ?? "";
  // Canonical base64 of exactly 32 random bytes.
  if (!/^[A-Za-z0-9+/]{43}=$/.test(raw)) return null;
  const key = Buffer.from(raw, "base64");
  return key.length === 32 && key.toString("base64") === raw ? key : null;
}
export function webhooksConfigured() {
  return encryptionKey() !== null;
}
export function sealWebhook(value: string, context: string) {
  const key = encryptionKey();
  if (!key)
    throw new ApiError(503, "WEBHOOK_NOT_CONFIGURED", "Webhook encryption is not configured");
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context));
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}
export function openWebhook(value: string, context: string) {
  const key = encryptionKey();
  if (!key) throw Error("Webhook encryption not configured");
  const [v, iv, tag, data, ...extra] = value.split(".");
  if (v !== "v1" || !iv || !tag || !data || extra.length) throw Error("Invalid encrypted webhook");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(data, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
export function webhookContext(businessId: string, id: string, field: "url" | "secret") {
  return JSON.stringify([businessId, id, field]);
}
export function parseWebhookUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError(400, "INVALID_WEBHOOK_URL", "Enter a public HTTPS webhook URL");
  }
  const host = url.hostname;
  if (
    raw.length > 2000 ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.hash ||
    url.port ||
    isIP(host) ||
    host.length > 253 ||
    !host.includes(".") ||
    host.endsWith(".") ||
    !host.split(".").every((p) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(p)) ||
    /\.(local|localhost|internal|lan|home|test|invalid|example|onion)$/i.test(host)
  )
    throw new ApiError(
      400,
      "INVALID_WEBHOOK_URL",
      "Use a public HTTPS domain on port 443 (no credentials or fragments)",
    );
  return url;
}
/** IPv4 only. Reject non-global, documentation, multicast, private, reserved,
 * link-local and known cloud-platform addresses. IPv6-only destinations are
 * intentionally unsupported rather than permitting an unchecked address. */
export function isPublicWebhookIPv4(address: string) {
  if (isIP(address) !== 4) return false;
  const [a, b, c, d] = address.split(".").map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113) ||
    (a === 168 && b === 63 && c === 129 && d === 16)
  );
}
async function lookupIPv4(host: string) {
  const resolver = new Resolver();
  const timer = setTimeout(() => resolver.cancel(), 2500);
  try {
    return await resolver.resolve4(host);
  } finally {
    clearTimeout(timer);
  }
}
export async function resolveWebhookAddress(
  url: URL,
  resolve: (host: string) => Promise<string[]> = lookupIPv4,
) {
  const addresses = await resolve(url.hostname);
  if (!addresses.length || !addresses.every(isPublicWebhookIPv4))
    throw Error("Destination blocked");
  return addresses[0];
}
export function webhookHeaders(
  secret: string,
  id: string,
  event: string,
  body: string,
  now = Date.now(),
) {
  const timestamp = String(Math.floor(now / 1000));
  return {
    "Content-Type": "application/json",
    "Content-Length": String(Buffer.byteLength(body)),
    "User-Agent": "LeadLoop-Webhooks/1.0",
    "X-LeadLoop-Delivery": id,
    "X-LeadLoop-Event": event,
    "X-LeadLoop-Timestamp": timestamp,
    "X-LeadLoop-Signature": "sha256=" + signPayload(secret, timestamp, body),
  };
}
export type WebhookSend = (
  url: string,
  secret: string,
  id: string,
  event: string,
  body: string,
) => Promise<number>;
/** Pin the already-vetted IPv4 address to the actual TLS connection. Preserve
 * hostname/SNI and normal certificate verification. No proxy or redirects. */
export const sendWebhook: WebhookSend = async (raw, secret, id, event, body) => {
  const url = parseWebhookUrl(raw),
    address = await resolveWebhookAddress(url);
  return new Promise<number>((resolve, reject) => {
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
        lookup: (_host, _options, callback) => callback(null, address, 4),
        headers: webhookHeaders(secret, id, event, body),
        signal: AbortSignal.timeout(8000),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        res.destroy();
        resolve(status);
      },
    );
    req.once("error", reject);
    req.end(body);
  });
};
export function webhookRetry(attempts: number, httpStatus: number | null) {
  const retryable =
    httpStatus === null || httpStatus === 408 || httpStatus === 429 || httpStatus >= 500;
  return {
    status: retryable && attempts < maxWebhookAttempts ? "PENDING" : "FAILED",
    delay: Math.min(3600000, 60000 * 2 ** Math.max(0, attempts - 1)),
  };
}
