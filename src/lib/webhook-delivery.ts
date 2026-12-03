import { Prisma } from "@/generated/prisma/client";
import { prisma as systemDb } from "@/lib/prisma";
import { tenantDb } from "@/lib/tenant-db";
import {
  maxWebhookAttempts,
  openWebhook,
  sendWebhook,
  webhookContext,
  webhooksConfigured,
  webhookRetry,
  type WebhookSend,
} from "@/lib/webhook-transport";

const lifetime = 7 * 86400000;
type Options = { businessId?: string; deliveryId?: string; limit?: number };
export async function processWebhookJobs(
  { businessId, deliveryId, limit = 8 }: Options = {},
  transport: WebhookSend = sendWebhook,
) {
  if (!webhooksConfigured() || businessId?.startsWith("demo-business-"))
    return { delivered: 0, failed: 0, pending: 0, cancelled: 0 };
  const scanner = businessId ? tenantDb(businessId) : systemDb;
  const stats = { delivered: 0, failed: 0, pending: 0, cancelled: 0 };
  const scope = businessId ? Prisma.sql`AND d."businessId"=${businessId}` : Prisma.empty;
  const single = deliveryId ? Prisma.sql`AND d.id=${deliveryId}` : Prisma.empty;
  const now = new Date();
  await scanner.webhookDelivery.updateMany({
    where: {
      ...(businessId ? { businessId } : { NOT: { businessId: { startsWith: "demo-business-" } } }),
      ...(deliveryId ? { id: deliveryId } : {}),
      OR: [
        { status: "PENDING", createdAt: { lt: new Date(now.getTime() - lifetime) } },
        {
          status: "SENDING",
          leaseExpiresAt: { lte: now },
          OR: [
            { attempts: { gte: maxWebhookAttempts } },
            { createdAt: { lt: new Date(now.getTime() - lifetime) } },
          ],
        },
      ],
    },
    data: {
      status: "FAILED",
      completedAt: now,
      leaseExpiresAt: null,
      lastError: "Delivery expired or retry limit reached",
    },
  });
  async function claim() {
    return scanner.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string; businessId: string }[]>`
    SELECT d.id,d."businessId" FROM "WebhookDelivery" d
    WHERE d."businessId" NOT LIKE 'demo-business-%' ${scope} ${single}
     AND d.attempts<${maxWebhookAttempts}
     AND d."createdAt">=timezone('UTC',now())-INTERVAL '7 days'
     AND d."nextAttemptAt"<=timezone('UTC',now())
     AND (d.status='PENDING' OR (d.status='SENDING' AND d."leaseExpiresAt"<=timezone('UTC',now())))
    ORDER BY d."nextAttemptAt",d.id LIMIT 1 FOR UPDATE SKIP LOCKED
   `;
      if (!row) return null;
      return tx.webhookDelivery.update({
        where: { id: row.id, businessId: row.businessId },
        data: {
          status: "SENDING",
          attempts: { increment: 1 },
          leaseExpiresAt: new Date(Date.now() + 60000),
        },
      });
    });
  }
  async function deliver() {
    const job = await claim();
    if (!job) return false;
    const db = tenantDb(job.businessId);
    const endpoint = await db.webhookEndpoint.findFirst({
      where: { id: job.endpointId, businessId: job.businessId },
    });
    const fence = {
      id: job.id,
      businessId: job.businessId,
      status: "SENDING",
      attempts: job.attempts,
    };
    if (!endpoint || endpoint.revokedAt || (!endpoint.enabled && job.event !== "webhook.test")) {
      await db.webhookDelivery.updateMany({
        where: fence,
        data: {
          status: "CANCELLED",
          completedAt: new Date(),
          leaseExpiresAt: null,
          lastError: "Endpoint paused or removed",
        },
      });
      stats.cancelled++;
      return true;
    }
    let httpStatus: number | null = null;
    try {
      const url = openWebhook(
        endpoint.urlCipher,
        webhookContext(job.businessId, endpoint.id, "url"),
      );
      const secret = openWebhook(
        endpoint.secretCipher,
        webhookContext(job.businessId, endpoint.id, "secret"),
      );
      const body = JSON.stringify({
        id: job.id,
        event: job.event,
        version: 1,
        occurredAt: job.createdAt.toISOString(),
        data: job.payload,
      });
      httpStatus = await transport(url, secret, job.id, job.event, body);
    } catch {
      /* never persist endpoint tokens, response bodies or exception text */
    }
    const success = httpStatus !== null && httpStatus >= 200 && httpStatus < 300;
    if (success) {
      const updated = await db.$transaction(async (tx) => {
        // Match endpoint-management lock order for test completion vs pause/remove.
        if (job.event === "webhook.test")
          await tx.$queryRaw`SELECT id FROM "WebhookEndpoint" WHERE id=${endpoint.id} AND "businessId"=${job.businessId} FOR UPDATE`;
        const result = await tx.webhookDelivery.updateMany({
          where: fence,
          data: {
            status: "DELIVERED",
            completedAt: new Date(),
            lastHttpStatus: httpStatus,
            lastError: null,
            leaseExpiresAt: null,
          },
        });
        if (result.count && job.event === "webhook.test")
          await tx.webhookEndpoint.updateMany({
            where: { id: endpoint.id, businessId: job.businessId, revokedAt: null },
            data: { verifiedAt: new Date() },
          });
        return result.count;
      });
      if (updated) stats.delivered++;
    } else {
      const retry = webhookRetry(job.attempts, httpStatus);
      const updated = await db.webhookDelivery.updateMany({
        where: fence,
        data: {
          status: retry.status,
          nextAttemptAt: new Date(Date.now() + retry.delay),
          completedAt: retry.status === "FAILED" ? new Date() : null,
          leaseExpiresAt: null,
          lastHttpStatus: httpStatus,
          lastError:
            httpStatus === null
              ? "Connection or destination validation failed"
              : "Receiver returned a non-success status",
        },
      });
      if (updated.count) {
        if (retry.status === "FAILED") stats.failed++;
        else stats.pending++;
      }
    }
    return true;
  }
  // Bounded concurrent claims, no network calls within DB transactions.
  const capped = Math.min(12, Math.max(1, limit));
  for (let i = 0; i < capped; i += 3) {
    const results = await Promise.all(
      Array.from({ length: Math.min(3, capped - i) }, () => deliver()),
    );
    if (results.every((r) => !r) || deliveryId) break;
  }
  if (!businessId)
    await systemDb.webhookDelivery.deleteMany({
      where: { completedAt: { lt: new Date(Date.now() - 30 * 86400000) } },
    });
  return stats;
}
