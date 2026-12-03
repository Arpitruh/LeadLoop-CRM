import { withApiMetrics } from "@/lib/api-metrics";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { requireWorkspace, requireOwner } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { durableLimit } from "@/lib/durable-rate-limit";
import { ApiError, fail, jsonBody, ok } from "@/lib/http";
import {
  parseWebhookUrl,
  sealWebhook,
  webhookContext,
  webhookEvents,
  webhooksConfigured,
} from "@/lib/webhook-transport";
import { processWebhookJobs } from "@/lib/webhook-delivery";

export const maxDuration = 60;
const endpointSelect = {
  id: true,
  name: true,
  host: true,
  events: true,
  enabled: true,
  verifiedAt: true,
  revokedAt: true,
  createdAt: true,
} as const;
const deliverySelect = {
  id: true,
  endpointId: true,
  event: true,
  status: true,
  attempts: true,
  lastHttpStatus: true,
  lastError: true,
  createdAt: true,
  nextAttemptAt: true,
  completedAt: true,
} as const;
const id = z.string().min(1).max(200);
const actionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("create"),
      name: z.string().trim().min(2).max(80),
      url: z.string().trim().max(2000),
      events: z.array(z.enum(webhookEvents)).min(1).max(webhookEvents.length),
    })
    .strict(),
  z.object({ action: z.enum(["enable", "pause", "remove", "test"]), id }).strict(),
  z.object({ action: z.literal("retry"), id }).strict(),
  z.object({ action: z.literal("process") }).strict(),
]);
async function handleGET() {
  try {
    const c = await requireWorkspace();
    requireOwner(c);
    const [endpoints, deliveries] = await Promise.all([
      c.db.webhookEndpoint.findMany({
        where: { businessId: c.businessId },
        select: endpointSelect,
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      c.db.webhookDelivery.findMany({
        where: { businessId: c.businessId },
        select: deliverySelect,
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);
    const response = ok({ endpoints, deliveries, configured: webhooksConfigured() });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (e) {
    return fail(e);
  }
}
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireOwner(c);
    requireRegularUser(c.user);
    const a = actionSchema.parse(await jsonBody(req));
    await durableLimit("webhook-management:" + c.businessId, 20, 60_000);
    const configured = webhooksConfigured();
    if (!configured && a.action !== "pause" && a.action !== "remove")
      throw new ApiError(503, "WEBHOOK_NOT_CONFIGURED", "Webhook encryption is not configured");
    if (a.action === "create") {
      const url = parseWebhookUrl(a.url),
        id = randomUUID(),
        secret = "llwh_" + randomBytes(32).toString("hex");
      const row = await c.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${c.businessId} FOR UPDATE`;
        if (
          (await tx.webhookEndpoint.count({
            where: { businessId: c.businessId, revokedAt: null },
          })) >= 10
        )
          throw new ApiError(400, "LIMIT", "Maximum ten non-removed webhook endpoints");
        const data = await tx.webhookEndpoint.create({
          data: {
            id,
            businessId: c.businessId,
            name: a.name,
            host: url.hostname,
            urlCipher: sealWebhook(url.href, webhookContext(c.businessId, id, "url")),
            secretCipher: sealWebhook(secret, webhookContext(c.businessId, id, "secret")),
            events: [...new Set(a.events)],
          },
          select: endpointSelect,
        });
        await tx.workspaceAudit.create({
          data: {
            businessId: c.businessId,
            actorId: c.user.id,
            action: "WEBHOOK_CREATED",
            target: id,
          },
        });
        return data;
      });
      const result = ok({ endpoint: row, secret }, 201);
      result.headers.set("Cache-Control", "no-store");
      return result;
    }
    if (a.action === "process")
      return ok(await processWebhookJobs({ businessId: c.businessId, limit: 6 }));
    if (a.action === "retry") {
      const row = await c.db.$transaction(async (tx) => {
        const d = await tx.webhookDelivery.findFirst({
          where: {
            businessId: c.businessId,
            id: a.id,
            status: "FAILED",
            createdAt: { gte: new Date(Date.now() - 7 * 86400000) },
          },
          include: { endpoint: true },
        });
        if (!d || d.endpoint.revokedAt || (!d.endpoint.enabled && d.event !== "webhook.test"))
          throw new ApiError(404, "NOT_FOUND", "Retryable delivery not found");
        const r = await tx.webhookDelivery.updateMany({
          where: { id: d.id, businessId: c.businessId, status: "FAILED" },
          data: {
            status: "PENDING",
            attempts: 0,
            nextAttemptAt: new Date(),
            completedAt: null,
            leaseExpiresAt: null,
            lastError: null,
            lastHttpStatus: null,
          },
        });
        if (!r.count)
          throw new ApiError(409, "CONFLICT", "Delivery state changed; refresh and try again");
        await tx.workspaceAudit.create({
          data: {
            businessId: c.businessId,
            actorId: c.user.id,
            action: "WEBHOOK_RETRY",
            target: d.id,
          },
        });
        return d.id;
      });
      return ok(await processWebhookJobs({ businessId: c.businessId, deliveryId: row, limit: 1 }));
    }
    const result = await c.db.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "WebhookEndpoint" WHERE id=${a.id} AND "businessId"=${c.businessId} AND "revokedAt" IS NULL FOR UPDATE`;
      if (!locked) throw new ApiError(404, "NOT_FOUND", "Webhook endpoint not found");
      const endpoint = await tx.webhookEndpoint.findUniqueOrThrow({
        where: { id: a.id, businessId: c.businessId },
      });
      if (a.action === "test") {
        const existing = await tx.webhookDelivery.findFirst({
          where: {
            businessId: c.businessId,
            endpointId: a.id,
            event: "webhook.test",
            status: { in: ["PENDING", "SENDING"] },
          },
          select: { id: true },
        });
        if (existing)
          throw new ApiError(
            409,
            "TEST_PENDING",
            "A test is already pending; process queued deliveries or wait for retry",
          );
        const d = await tx.webhookDelivery.create({
          data: {
            businessId: c.businessId,
            endpointId: a.id,
            event: "webhook.test",
            payload: { sample: true, message: "LeadLoop connection test" },
            createdAt: new Date(),
            nextAttemptAt: new Date(),
          },
          select: { id: true },
        });
        await tx.workspaceAudit.create({
          data: {
            businessId: c.businessId,
            actorId: c.user.id,
            action: "WEBHOOK_TEST",
            target: a.id,
          },
        });
        return { testId: d.id };
      }
      if (a.action === "enable" && !endpoint.verifiedAt)
        throw new ApiError(
          400,
          "NOT_VERIFIED",
          "Send a successful test before enabling this endpoint",
        );
      const now = new Date();
      await tx.webhookEndpoint.update({
        where: { id: a.id, businessId: c.businessId },
        data: {
          enabled: a.action === "enable",
          ...(a.action === "remove" ? { revokedAt: now, urlCipher: "", secretCipher: "" } : {}),
        },
      });
      if (a.action !== "enable")
        await tx.webhookDelivery.updateMany({
          where: {
            businessId: c.businessId,
            endpointId: a.id,
            status: { in: ["PENDING", "SENDING"] },
          },
          data: {
            status: "CANCELLED",
            completedAt: now,
            leaseExpiresAt: null,
            lastError: "Endpoint paused or removed",
          },
        });
      await tx.workspaceAudit.create({
        data: {
          businessId: c.businessId,
          actorId: c.user.id,
          action: "WEBHOOK_" + a.action.toUpperCase(),
          target: a.id,
        },
      });
      return { updated: true };
    });
    if ("testId" in result && result.testId)
      return ok(
        await processWebhookJobs({ businessId: c.businessId, deliveryId: result.testId, limit: 1 }),
      );
    return ok(result);
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/integrations/webhooks", "GET", handleGET);
export const POST = withApiMetrics("/api/v1/integrations/webhooks", "POST", handlePOST);
