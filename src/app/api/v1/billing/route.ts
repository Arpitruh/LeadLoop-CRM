import { withApiMetrics } from "@/lib/api-metrics";
import { durableLimit } from "@/lib/durable-rate-limit";
import { z } from "zod";
import { requireWorkspace, requireCapability } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { billingConfigured, stripeRequest } from "@/lib/billing";
import { jsonBody, ok, fail, ApiError } from "@/lib/http";
async function handleGET() {
  try {
    const c = await requireWorkspace();
    requireCapability(c, "manageBilling");
    const row = await c.db.workspaceSubscription.findUnique({
      where: { businessId: c.businessId },
      select: { plan: true, state: true, periodEnd: true },
    });
    return ok({
      subscription: row ?? { plan: "FREE", state: "ACTIVE", periodEnd: null },
      configured: billingConfigured(),
    });
  } catch (e) {
    return fail(e);
  }
}
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    requireCapability(c, "manageBilling");
    if (!billingConfigured())
      throw new ApiError(503, "BILLING_NOT_CONFIGURED", "Stripe billing is not configured");
    await durableLimit("billing:" + c.businessId, 5, 60000);
    const { kind } = z.object({ kind: z.enum(["checkout", "portal"]) }).parse(await jsonBody(req));
    const current = await c.db.workspaceSubscription.findUnique({
      where: { businessId: c.businessId },
    });
    const origin = new URL(process.env.BETTER_AUTH_URL ?? "");
    if (origin.protocol !== "https:" && process.env.NODE_ENV === "production")
      throw new ApiError(503, "BILLING_CONFIG", "Billing requires HTTPS");
    const returnUrl = new URL("/billing", origin).href;
    if (kind === "portal") {
      if (!current?.providerCustomerId)
        throw new ApiError(400, "NO_CUSTOMER", "No billing customer yet");
      const res = await stripeRequest(
        "billing_portal/sessions",
        new URLSearchParams({ customer: current.providerCustomerId, return_url: returnUrl }),
      );
      return ok({ url: res.url });
    }
    if (
      current?.providerSubscriptionId &&
      ["ACTIVE", "TRIALING", "PAST_DUE"].includes(current.state)
    )
      throw new ApiError(
        409,
        "SUBSCRIPTION_EXISTS",
        "Use Manage subscription for your existing plan",
      );
    const params = new URLSearchParams({
      mode: "subscription",
      "line_items[0][price]": process.env.STRIPE_PRICE_ID!,
      "line_items[0][quantity]": "1",
      success_url: returnUrl + "?checkout=success",
      cancel_url: returnUrl,
      client_reference_id: c.businessId,
      "subscription_data[metadata][businessId]": c.businessId,
      "metadata[businessId]": c.businessId,
    });
    if (current?.providerCustomerId) params.set("customer", current.providerCustomerId);
    else params.set("customer_email", c.user.email);
    const res = await stripeRequest(
      "checkout/sessions",
      params,
      "leadloop-" + c.businessId + "-" + Math.floor(Date.now() / 3600000),
    );
    return ok({ url: res.url });
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/billing", "GET", handleGET);
export const POST = withApiMetrics("/api/v1/billing", "POST", handlePOST);
