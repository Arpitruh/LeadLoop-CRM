import { gmailThreadRef } from "@/lib/communication-inbox";
import { withApiMetrics } from "@/lib/api-metrics";
import { communicationConfigured, processCommunicationJobs } from "@/lib/communication-delivery";
import { requireRegularUser } from "@/lib/demo";
import { durableLimit } from "@/lib/durable-rate-limit";
import { z } from "zod";
import { requireWorkspace, assertLeadAccess } from "@/lib/tenant";
import { requireSameOrigin } from "@/lib/origin";
import { visibleLeadWhere } from "@/lib/lead-service";
import { ok, fail, jsonBody, ApiError } from "@/lib/http";
const schema = z.object({
  leadId: z.string(),
  channel: z.enum(["EMAIL", "CALL", "WHATSAPP", "MEETING"]),
  direction: z.enum(["INBOUND", "OUTBOUND"]),
  subject: z.string().trim().max(180).optional(),
  body: z.string().trim().min(1).max(4000),
  status: z.enum(["LOGGED", "DRAFT", "QUEUED"]).default("LOGGED"),
  scheduledAt: z.iso.datetime({ offset: true }).optional(),
  replyToId: z.string().min(1).max(300).optional(),
});
async function handleGET(req: Request) {
  try {
    const c = await requireWorkspace();
    const leadId = new URL(req.url).searchParams.get("leadId");
    return ok(
      await c.db.communication.findMany({
        where: {
          businessId: c.businessId,
          lead: {
            ...visibleLeadWhere(c.businessId, c.user.id, c.role),
            ...(leadId ? { id: leadId } : {}),
          },
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    );
  } catch (e) {
    return fail(e);
  }
}
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const { replyToId, ...input } = schema.parse(await jsonBody(req));
    if (input.status === "QUEUED") {
      requireRegularUser(c.user);
      if (!communicationConfigured())
        throw new ApiError(
          503,
          "COMMUNICATION_NOT_CONFIGURED",
          "Email transport is not configured",
        );
      if (input.channel !== "EMAIL" || input.direction !== "OUTBOUND")
        throw new ApiError(400, "CHANNEL", "Only outbound email can be queued");
      await durableLimit("communication:" + c.businessId, 20, 60000);
    }
    const item = await c.db.$transaction(async (tx) => {
      const lead = await tx.lead.findFirst({
        where: { id: input.leadId, businessId: c.businessId, deletedAt: null },
        include: { contact: true },
      });
      assertLeadAccess(c, lead);
      if (
        input.status === "QUEUED" &&
        (!lead!.contact.email || !lead!.contact.consentAt || lead!.contact.doNotContact)
      )
        throw new ApiError(400, "CONSENT", "A consenting contact with an email is required");
      let linkedThreadId: string | null = null;
      if (replyToId) {
        const anchor = await tx.communication.findFirst({
          where: {
            id: replyToId,
            businessId: c.businessId,
            leadId: input.leadId,
            channel: input.channel,
          },
          select: { channel: true, linkedThreadId: true, provider: true, providerThreadId: true },
        });
        if (!anchor || input.direction !== "OUTBOUND")
          throw new ApiError(404, "NOT_FOUND", "Conversation not found");
        linkedThreadId = gmailThreadRef(anchor);
      }
      const record = await tx.communication.create({
        data: {
          ...input,
          businessId: c.businessId,
          actorId: c.user.id,
          linkedThreadId,
          scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
          recipient: input.status === "QUEUED" ? lead!.contact.email : null,
          nextAttemptAt:
            input.status === "QUEUED"
              ? input.scheduledAt
                ? new Date(input.scheduledAt)
                : new Date()
              : null,
        },
      });
      await tx.leadEvent.create({
        data: {
          businessId: c.businessId,
          leadId: input.leadId,
          actorId: c.user.id,
          action: "COMMUNICATION_LOGGED",
          toValue: input.channel,
        },
      });
      return record;
    });
    if (input.status === "QUEUED" && !input.scheduledAt)
      await processCommunicationJobs(c.businessId, 1).catch(() => undefined);
    return ok(item, 201);
  } catch (e) {
    return fail(e);
  }
}
async function handlePATCH(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const input = z
      .object({
        id: z.string().min(1).max(300),
        status: z.enum(["DRAFT", "LOGGED", "QUEUED", "CANCELLED"]),
        subject: z.string().trim().max(180).optional(),
        body: z.string().trim().min(1).max(4000).optional(),
        scheduledAt: z.iso.datetime({ offset: true }).nullable().optional(),
        expectedUpdatedAt: z.iso.datetime({ offset: true }).optional(),
      })
      .parse(await jsonBody(req));
    if (input.status === "QUEUED") {
      requireRegularUser(c.user);
      if (!communicationConfigured())
        throw new ApiError(
          503,
          "COMMUNICATION_NOT_CONFIGURED",
          "Email transport is not configured",
        );
      await durableLimit("communication:" + c.businessId, 20, 60000);
    }
    const result = await c.db.$transaction(async (tx) => {
      const row = await tx.communication.findFirst({
        where: {
          id: input.id,
          businessId: c.businessId,
          actorId: c.user.id,
          status: input.status === "CANCELLED" ? "QUEUED" : "DRAFT",
        },
        include: { lead: { include: { contact: true } } },
      });
      if (!row) throw new ApiError(404, "NOT_FOUND", "Editable draft or queued message not found");
      assertLeadAccess(c, row.lead);
      if (input.expectedUpdatedAt && row.updatedAt.toISOString() !== input.expectedUpdatedAt)
        throw new ApiError(
          409,
          "DRAFT_CHANGED",
          "Message changed. Reopen the conversation before editing.",
        );
      if (
        input.status === "QUEUED" &&
        (row.channel !== "EMAIL" ||
          row.direction !== "OUTBOUND" ||
          !row.lead.contact.email ||
          !row.lead.contact.consentAt ||
          row.lead.contact.doNotContact)
      )
        throw new ApiError(400, "CONSENT", "A consenting contact with an email is required");
      const scheduledAt =
        input.scheduledAt === undefined
          ? row.scheduledAt
          : input.scheduledAt
            ? new Date(input.scheduledAt)
            : null;
      const updated = await tx.communication.updateMany({
        where: {
          id: row.id,
          businessId: c.businessId,
          actorId: c.user.id,
          status: row.status,
          updatedAt: row.updatedAt,
        },
        data: {
          status: input.status,
          ...(input.status !== "CANCELLED"
            ? {
                ...(input.subject !== undefined ? { subject: input.subject } : {}),
                ...(input.body !== undefined ? { body: input.body } : {}),
                scheduledAt,
              }
            : {}),
          ...(input.status === "QUEUED"
            ? { recipient: row.lead.contact.email, nextAttemptAt: scheduledAt ?? new Date() }
            : {}),
          ...(input.status === "CANCELLED" ? { nextAttemptAt: null } : {}),
        },
      });
      if (!updated.count)
        throw new ApiError(
          409,
          "DRAFT_CHANGED",
          "Message changed. Reopen the conversation before editing.",
        );
      if (input.status !== "DRAFT")
        await tx.leadEvent.create({
          data: {
            businessId: c.businessId,
            leadId: row.leadId,
            actorId: c.user.id,
            action:
              input.status === "CANCELLED" ? "COMMUNICATION_CANCELLED" : "COMMUNICATION_LOGGED",
            toValue: row.channel,
          },
        });
      return updated;
    });
    if (input.status === "QUEUED" && !input.scheduledAt)
      await processCommunicationJobs(c.businessId, 1).catch(() => undefined);
    return ok(result);
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/communications", "GET", handleGET);
export const POST = withApiMetrics("/api/v1/communications", "POST", handlePOST);
export const PATCH = withApiMetrics("/api/v1/communications", "PATCH", handlePATCH);
