import { z } from "zod";
import { tenantDb } from "@/lib/tenant-db";
import { stripeRequest, verifyStripeSignature, billingConfigured } from "@/lib/billing";
import { ok, fail, ApiError } from "@/lib/http";
export async function POST(req: Request) {
  try {
    if (!billingConfigured())
      throw new ApiError(503, "BILLING_NOT_CONFIGURED", "Billing unavailable");
    const raw = await req.text();
    if (raw.length > 200000) throw new ApiError(413, "TOO_LARGE", "Payload too large");
    if (
      !verifyStripeSignature(
        raw,
        req.headers.get("stripe-signature"),
        process.env.STRIPE_WEBHOOK_SECRET!,
      )
    )
      throw new ApiError(401, "INVALID_SIGNATURE", "Invalid webhook signature");
    const event = z
      .object({ type: z.string(), data: z.object({ object: z.record(z.string(), z.unknown()) }) })
      .parse(JSON.parse(raw));
    const obj = event.data.object;
    const id =
      event.type === "checkout.session.completed"
        ? obj.subscription
        : event.type.startsWith("customer.subscription.")
          ? obj.id
          : null;
    if (typeof id !== "string" || !/^sub_[a-zA-Z0-9]+$/.test(id)) return ok({ ignored: true });
    // Fetch the current provider snapshot instead of trusting out-of-order event bodies.
    const sub = await stripeRequest("subscriptions/" + encodeURIComponent(id));
    const businessId = sub.metadata?.businessId;
    if (
      typeof businessId !== "string" ||
      !businessId ||
      businessId.length > 200 ||
      businessId.startsWith("demo-business-")
    )
      return ok({ ignored: true });
    const prisma = tenantDb(businessId);
    if (!(await prisma.business.findUnique({ where: { id: businessId } })))
      return ok({ ignored: true });
    const validPrice = sub.items?.data?.some(
      (i: { price?: { id?: string } }) => i.price?.id === process.env.STRIPE_PRICE_ID,
    );
    if (!validPrice) return ok({ ignored: true });
    const state = String(sub.status).toUpperCase(),
      active = ["ACTIVE", "TRIALING"].includes(state);
    const period = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
    const data = {
      plan: active ? "PRO" : "FREE",
      state,
      provider: "STRIPE",
      providerCustomerId: typeof sub.customer === "string" ? sub.customer : null,
      providerSubscriptionId: id,
      periodEnd: typeof period === "number" ? new Date(period * 1000) : null,
    };
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${businessId} FOR UPDATE`;
      const existing = await tx.workspaceSubscription.findUnique({ where: { businessId } });
      if (
        existing?.providerSubscriptionId &&
        existing.providerSubscriptionId !== id &&
        ["ACTIVE", "TRIALING", "PAST_DUE"].includes(existing.state)
      )
        return;
      await tx.workspaceSubscription.upsert({
        where: { businessId },
        create: { businessId, ...data },
        update: data,
      });
    });
    return ok({ received: true });
  } catch (e) {
    return fail(e);
  }
}
