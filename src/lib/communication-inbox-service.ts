import type { Prisma } from "@/generated/prisma/client";
import type { PolicyContext } from "@/lib/policy";
import { visibleLeadWhere } from "@/lib/policy";
import type { TenantDb } from "@/lib/tenant-db";
import { ApiError } from "@/lib/api-error";
import {
  gmailThreadRef,
  type InboxPage,
  type InboxView,
  type CommunicationChannel,
} from "@/lib/communication-inbox";
const PAGE_SIZE = 80;
type Options = {
  q?: string;
  channel?: CommunicationChannel;
  view?: InboxView;
  leadId?: string;
  thread?: string;
  cursor?: string;
};
export function accessibleCommunications(context: PolicyContext): Prisma.CommunicationWhereInput {
  return { businessId: context.businessId, lead: visibleLeadWhere(context) };
}
export function receiptScope(context: PolicyContext) {
  return { businessId: context.businessId, userId: context.userId };
}
export async function inboxPage(
  db: TenantDb,
  context: PolicyContext,
  opts: Options = {},
): Promise<InboxPage> {
  return db.$transaction(async (tx) => {
    const scope = accessibleCommunications(context);
    const conditions: Prisma.CommunicationWhereInput[] = [scope];
    if (opts.thread) {
      const anchor = await tx.communication.findFirst({
        where: { ...scope, id: opts.thread },
        select: {
          leadId: true,
          channel: true,
          linkedThreadId: true,
          provider: true,
          providerThreadId: true,
        },
      });
      if (!anchor) throw new ApiError(404, "NOT_FOUND", "Conversation not found");
      const thread = gmailThreadRef(anchor);
      conditions.push({ leadId: anchor.leadId, channel: anchor.channel });
      if (anchor.channel === "EMAIL")
        conditions.push(
          thread
            ? { OR: [{ provider: "GMAIL", providerThreadId: thread }, { linkedThreadId: thread }] }
            : {
                linkedThreadId: null,
                OR: [
                  { providerThreadId: null },
                  { provider: null },
                  { provider: { not: "GMAIL" } },
                ],
              },
        );
    } else {
      if (opts.leadId) conditions.push({ leadId: opts.leadId });
      if (opts.channel) conditions.push({ channel: opts.channel });
      if (opts.view === "unread")
        conditions.push({ direction: "INBOUND", receipts: { none: receiptScope(context) } });
      if (opts.view === "drafts") conditions.push({ status: "DRAFT" });
      if (opts.view === "outbound")
        conditions.push({ direction: "OUTBOUND", status: { not: "DRAFT" } });
      if (opts.view === "scheduled") conditions.push({ status: "QUEUED" });
      if (opts.view === "failed")
        conditions.push({ status: { in: ["FAILED", "UNKNOWN", "CANCELLED"] } });
      if (opts.q) {
        const match = { contains: opts.q, mode: "insensitive" as const };
        conditions.push({
          OR: [
            { subject: match },
            { body: match },
            { lead: { title: match } },
            { lead: { contact: { name: match } } },
          ],
        });
      }
    }
    if (opts.cursor) {
      const cursor = await tx.communication.findFirst({
        where: { ...scope, id: opts.cursor },
        select: { id: true, createdAt: true },
      });
      if (!cursor) throw new ApiError(404, "NOT_FOUND", "Page cursor no longer available");
      conditions.push({
        OR: [
          { createdAt: { lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, id: { lt: cursor.id } },
        ],
      });
    }
    const records = await tx.communication.findMany({
      where: { AND: conditions },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1,
      select: {
        id: true,
        leadId: true,
        actorId: true,
        channel: true,
        direction: true,
        subject: true,
        body: true,
        status: true,
        provider: true,
        providerThreadId: true,
        linkedThreadId: true,
        providerMetadata: true,
        createdAt: true,
        updatedAt: true,
        providerTimestamp: true,
        scheduledAt: true,
        lead: { select: { title: true, contact: { select: { name: true } } } },
        receipts: { where: receiptScope(context), select: { communicationId: true } },
      },
    });
    return {
      businessId: context.businessId,
      userId: context.userId,
      nextCursor: records.length > PAGE_SIZE ? records[PAGE_SIZE - 1].id : null,
      rows: records.slice(0, PAGE_SIZE).map(({ receipts, ...r }) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        providerTimestamp: r.providerTimestamp?.toISOString() ?? null,
        scheduledAt: r.scheduledAt?.toISOString() ?? null,
        read: r.direction !== "INBOUND" || receipts.length > 0,
      })),
    };
  });
}
export async function markCommunications(
  db: TenantDb,
  context: PolicyContext,
  ids: string[],
  read: boolean,
) {
  const unique = [...new Set(ids)];
  return db.$transaction(async (tx) => {
    const scope = receiptScope(context);
    const rows = await tx.communication.count({
      where: { ...accessibleCommunications(context), direction: "INBOUND", id: { in: unique } },
    });
    if (rows !== unique.length)
      throw new ApiError(404, "NOT_FOUND", "One or more messages are no longer accessible");
    if (read)
      await tx.communicationReceipt.createMany({
        data: unique.map((communicationId) => ({ ...scope, communicationId })),
        skipDuplicates: true,
      });
    else
      await tx.communicationReceipt.deleteMany({
        where: { ...scope, communicationId: { in: unique } },
      });
    return { updated: unique.length };
  });
}
