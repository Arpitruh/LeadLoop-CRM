import { z } from "zod";
import { requireWorkspace, requireCapability, assertAssignee } from "@/lib/tenant";
import { requireSameOrigin } from "@/lib/origin";
import { fail, jsonBody, ok, ApiError } from "@/lib/http";
import { visibleLeadWhere } from "@/lib/lead-service";
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("archive"), ids: z.array(z.string().max(200)).min(1).max(100) }),
  z.object({
    action: z.literal("assign"),
    ids: z.array(z.string().max(200)).min(1).max(100),
    assignee: z.string().max(200).nullable(),
  }),
]);
export async function POST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace(),
      input = schema.parse(await jsonBody(req));
    requireCapability(c, input.action === "archive" ? "archive" : "assign");
    if (input.action === "assign" && input.assignee) await assertAssignee(c, input.assignee);
    const ids = [...new Set(input.ids)];
    const result = await c.db.$transaction(async (tx) => {
      const where = { ...visibleLeadWhere(c.businessId, c.user.id, c.role), id: { in: ids } };
      const records = await tx.lead.findMany({ where, select: { id: true, assignedToId: true } });
      if (records.length !== ids.length)
        throw new ApiError(404, "NOT_FOUND", "A selected lead is no longer available");
      const updated = await tx.lead.updateMany({
        where,
        data:
          input.action === "archive" ? { deletedAt: new Date() } : { assignedToId: input.assignee },
      });
      if (updated.count !== ids.length)
        throw new ApiError(409, "CONFLICT", "The selection changed; refresh and retry");
      await tx.leadEvent.createMany({
        data: records.map((record) => ({
          businessId: c.businessId,
          leadId: record.id,
          actorId: c.user.id,
          action: input.action === "archive" ? "DELETED" : "ASSIGNED",
          ...(input.action === "assign"
            ? { fromValue: record.assignedToId, toValue: input.assignee }
            : {}),
        })),
      });
      return updated.count;
    });
    return ok({ updated: result });
  } catch (e) {
    return fail(e);
  }
}
