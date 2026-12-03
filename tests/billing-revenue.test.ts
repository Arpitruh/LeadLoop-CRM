import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { verifyStripeSignature } from "@/lib/billing";
import { documentTotal } from "@/lib/revenue";
describe("billing webhook", () => {
  it("rejects tampered, expired and unsigned events", () => {
    const raw = '{"type":"checkout.session.completed"}',
      t = 1000,
      secret = "test-key";
    const sign = createHmac("sha256", secret)
      .update(t + "." + raw)
      .digest("hex");
    const header = "t=" + t + ",v1=" + sign;
    expect(verifyStripeSignature(raw, header, secret, t)).toBe(true);
    expect(verifyStripeSignature(raw + " ", header, secret, t)).toBe(false);
    expect(verifyStripeSignature(raw, header, secret, t + 301)).toBe(false);
    expect(verifyStripeSignature(raw, null, secret, t)).toBe(false);
  });
});
describe("revenue totals", () => {
  it("uses integer minor units and rejects overflow", () => {
    expect(
      documentTotal([{ productId: "a", name: "Service", quantity: 2, unitPriceMinor: 25000 }]),
    ).toBe(50000);
    expect(() =>
      documentTotal([
        { productId: "a", name: "Service", quantity: 10000, unitPriceMinor: 2000000000 },
      ]),
    ).toThrow();
  });
});
