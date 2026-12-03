import { EMAIL_PROVIDER, WHATSAPP, notificationStatus } from "@/lib/communication-providers";
import { prisma as systemDb } from "@/lib/prisma";
import { tenantDb } from "@/lib/tenant-db";
export function communicationConfigured() {
  return Boolean(
    process.env.NOTIFICATION_SERVICE_URL &&
    process.env.NOTIFICATION_SERVICE_API_KEY &&
    process.env.NOTIFICATION_TEMPLATE_CRM_MESSAGE,
  );
}
export async function processCommunicationJobs(businessId?: string, limit = 10) {
  const prisma = businessId ? tenantDb(businessId) : systemDb;
  if (!communicationConfigured()) return { accepted: 0, failed: 0 };
  const endpoint = new URL("/api/v1/notifications/send", process.env.NOTIFICATION_SERVICE_URL!);
  if (endpoint.protocol !== "https:" && process.env.NODE_ENV === "production")
    throw new Error("Notification transport requires HTTPS");
  let accepted = 0,
    failed = 0;
  for (let i = 0; i < limit; i++) {
    const claimed = await prisma.$transaction(async (tx) => {
      const rows = businessId
        ? await tx.$queryRaw<
            { id: string }[]
          >`SELECT id FROM "Communication" WHERE "businessId"=${businessId} AND channel='EMAIL' AND (status='QUEUED' OR (status='SENDING' AND "leaseExpiresAt"<=NOW())) AND "nextAttemptAt"<=NOW() ORDER BY "nextAttemptAt" LIMIT 1 FOR UPDATE SKIP LOCKED`
        : await tx.$queryRaw<
            { id: string }[]
          >`SELECT id FROM "Communication" WHERE channel='EMAIL' AND (status='QUEUED' OR (status='SENDING' AND "leaseExpiresAt"<=NOW())) AND "nextAttemptAt"<=NOW() ORDER BY "nextAttemptAt" LIMIT 1 FOR UPDATE SKIP LOCKED`;
      if (!rows[0]) return null;
      return tx.communication.update({
        where: { id: rows[0].id },
        data: {
          status: "SENDING",
          attempts: { increment: 1 },
          leaseExpiresAt: new Date(Date.now() + 60000),
        },
      });
    });
    if (!claimed) break;
    const lead = await prisma.lead.findFirst({
      where: { id: claimed.leadId, businessId: claimed.businessId, deletedAt: null },
      include: { contact: true },
    });
    const valid =
      lead &&
      lead.contact.consentAt &&
      !lead.contact.doNotContact &&
      lead.contact.email === claimed.recipient &&
      claimed.recipient;
    if (!valid) {
      await prisma.communication.updateMany({
        where: { id: claimed.id, status: "SENDING", attempts: claimed.attempts },
        data: { status: "CANCELLED", leaseExpiresAt: null },
      });
      continue;
    }
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": process.env.NOTIFICATION_SERVICE_API_KEY!,
        },
        body: JSON.stringify({
          recipient: claimed.recipient,
          channel: "email",
          templateId: process.env.NOTIFICATION_TEMPLATE_CRM_MESSAGE,
          payloadData: {
            subject: claimed.subject || "LeadLoop follow-up",
            message: claimed.body,
            appName: "LeadLoop CRM",
          },
          idempotencyKey: "leadloop:crm-message:" + claimed.id,
        }),
        signal: AbortSignal.timeout(12000),
        cache: "no-store",
        redirect: "error",
      });
      if (![200, 202].includes(response.status)) throw Error("Provider rejected");
      const result = await response.json().catch(() => null);
      const providerMessageId =
        typeof result?.notificationId === "string" &&
        /^[a-zA-Z0-9_-]{1,200}$/.test(result.notificationId)
          ? result.notificationId
          : null;
      await prisma.communication.updateMany({
        where: { id: claimed.id, status: "SENDING", attempts: claimed.attempts },
        data: {
          status: notificationStatus(result?.status) ?? "ACCEPTED",
          provider: EMAIL_PROVIDER,
          providerMessageId,
          providerStatusAt: new Date(),
          leaseExpiresAt: null,
        },
      });
      accepted++;
    } catch {
      await prisma.communication.updateMany({
        where: { id: claimed.id, status: "SENDING", attempts: claimed.attempts },
        data: {
          status: claimed.attempts >= 3 ? "FAILED" : "QUEUED",
          leaseExpiresAt: null,
          nextAttemptAt: new Date(Date.now() + 60000 * claimed.attempts),
        },
      });
      failed++;
    }
  }
  return { accepted, failed };
}

/** Poll the existing notification service by server-owned provider ID. SENT means
 * provider accepted delivery, not that the destination inbox received the email. */
export async function refreshCommunicationStatuses(businessId?: string, limit = 20) {
  const prisma = businessId ? tenantDb(businessId) : systemDb;
  const where = businessId ? { businessId } : {};
  await prisma.communication.updateMany({
    where: {
      ...where,
      provider: WHATSAPP,
      status: "SENDING",
      providerStatusAt: { lt: new Date(Date.now() - 120000) },
    },
    data: { status: "UNKNOWN" },
  });
  if (!communicationConfigured()) return { checked: 0, updated: 0 };
  const base = new URL("/api/v1/notifications/", process.env.NOTIFICATION_SERVICE_URL!);
  if (base.protocol !== "https:" && process.env.NODE_ENV === "production")
    throw new Error("Notification transport requires HTTPS");
  const rows = await prisma.communication.findMany({
    where: {
      ...where,
      provider: EMAIL_PROVIDER,
      providerMessageId: { not: null },
      status: { in: ["ACCEPTED", "UNKNOWN"] },
    },
    orderBy: { providerStatusAt: "asc" },
    select: {
      id: true,
      businessId: true,
      providerMessageId: true,
      status: true,
      providerStatusAt: true,
    },
    take: limit,
  });
  let checked = 0,
    updated = 0;
  for (let i = 0; i < rows.length; i += 4)
    await Promise.all(
      rows.slice(i, i + 4).map(async (row) => {
        let mapped: string | null = null;
        try {
          const r = await fetch(new URL(encodeURIComponent(row.providerMessageId!), base), {
            headers: { "x-api-key": process.env.NOTIFICATION_SERVICE_API_KEY! },
            signal: AbortSignal.timeout(5000),
            cache: "no-store",
            redirect: "error",
          });
          if (r.ok) {
            const value = (await r.json()).notification;
            if (value?.id === row.providerMessageId && value?.channel === "email")
              mapped = notificationStatus(value.status);
          }
        } catch {
          /* Next poll will retry; no provider data is exposed. */
        }
        // Rotate failed polls too, avoiding starvation of newer records.
        const result = await prisma.communication.updateMany({
          where: {
            id: row.id,
            businessId: row.businessId,
            status: row.status,
            providerStatusAt: row.providerStatusAt,
          },
          data: { status: mapped ?? row.status, providerStatusAt: new Date() },
        });
        if (mapped) {
          checked++;
          if (result.count && mapped !== row.status) updated++;
        }
      }),
    );
  return { checked, updated };
}
