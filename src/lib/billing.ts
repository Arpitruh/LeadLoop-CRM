import { createHmac, timingSafeEqual } from "node:crypto";
import { ApiError } from "@/lib/http";
export function verifyStripeSignature(
  raw: string,
  header: string | null,
  secret: string,
  now = Math.floor(Date.now() / 1000),
) {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.split("="));
  const t = parts.find((p) => p[0] === "t")?.[1];
  if (!t || !/^\d+$/.test(t) || Math.abs(now - Number(t)) > 300) return false;
  const expected = createHmac("sha256", secret)
    .update(t + "." + raw)
    .digest();
  return parts
    .filter((p) => p[0] === "v1")
    .some((p) => {
      const sig = p[1];
      return (
        /^[a-f0-9]{64}$/i.test(sig ?? "") && timingSafeEqual(Buffer.from(sig, "hex"), expected)
      );
    });
}
export function billingConfigured() {
  return Boolean(
    process.env.STRIPE_SECRET_KEY &&
    process.env.STRIPE_PRICE_ID &&
    process.env.STRIPE_WEBHOOK_SECRET,
  );
}
export async function stripeRequest(
  path: string,
  params?: URLSearchParams,
  idempotencyKey?: string,
) {
  if (!process.env.STRIPE_SECRET_KEY)
    throw new ApiError(503, "BILLING_NOT_CONFIGURED", "Billing provider is not configured");
  const response = await fetch("https://api.stripe.com/v1/" + path, {
    method: params ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + process.env.STRIPE_SECRET_KEY,
      ...(params ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: params,
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (!response.ok) throw new ApiError(502, "BILLING_PROVIDER", "Billing provider request failed");
  return response.json();
}
