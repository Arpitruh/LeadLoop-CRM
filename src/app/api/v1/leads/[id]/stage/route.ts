import { withApiMetrics } from "@/lib/api-metrics";
import { hasCapability } from "@/lib/permissions";
import { enqueueAutomations } from "@/lib/automation";
import { requireSameOrigin } from "@/lib/origin";
import { requireWorkspace, assertLeadAccess } from "@/lib/tenant";
import { jsonBody, ok, fail, ApiError } from "@/lib/http";
import { resolveStage } from "@/lib/custom-crm-service";
import { stageSchema } from "@/lib/validation";
type Ctx = { params: Promise<{ id: string }> };
async function handlePATCH(req: Request, { params }: Ctx) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const { id } = await params;
    const input = stageSchema.parse(await jsonBody(req));
    const saved = await c.db.$transaction(async (tx) => {
      const current = await tx.lead.findFirst({
        where: { id, businessId: c.businessId, deletedAt: null },
      });
      assertLeadAccess(c, current);
      const target = await resolveStage(
        c.businessId,
        input.pipelineId ?? current!.pipelineId,
        input.stageId ?? input.stage,
        tx,
      );
      const status = target.stage.status;
      if (
        current!.stage === status &&
        current!.pipelineId === target.data.pipelineId &&
        current!.pipelineStageId === target.data.pipelineStageId
      )
        return current;
      if (status === "LOST" && !input.lostReason?.trim())
        throw new ApiError(400, "LOST_REASON", "A lost reason is required");
      if (status === "WON" && input.valueMinor === undefined && current!.valueMinor === null)
        throw new ApiError(400, "WON_VALUE", "Enter the won value (in minor currency units)");
      const changed = await tx.lead.updateMany({
        where: {
          id,
          businessId: c.businessId,
          deletedAt: null,
          stage: current!.stage,
          pipelineId: current!.pipelineId,
          pipelineStageId: current!.pipelineStageId,
          ...(!hasCapability(c.role, "readAll") ? { assignedToId: c.user.id } : {}),
        },
        data: {
          ...target.data,
          lostReason: status === "LOST" ? input.lostReason : null,
          closedAt: ["WON", "LOST"].includes(status) ? new Date() : null,
          ...(input.valueMinor !== undefined ? { valueMinor: input.valueMinor } : {}),
        },
      });
      if (!changed.count)
        throw new ApiError(
          409,
          "STAGE_CONFLICT",
          "This lead changed. Refresh before moving it again.",
        );
      const updated = await tx.lead.findUniqueOrThrow({ where: { id } });
      const event = await tx.leadEvent.create({
        data: {
          businessId: c.businessId,
          leadId: id,
          actorId: c.user.id,
          action: "STAGE_CHANGED",
          fromValue: current!.pipelineStageId ?? current!.stage,
          toValue: target.pipeline.id ? target.stage.label : updated.stage,
        },
      });
      await enqueueAutomations(tx, updated, event.id, "STAGE_CHANGED");
      return updated;
    });
    return ok(saved);
  } catch (e) {
    return fail(e);
  }
}

export const PATCH = withApiMetrics("/api/v1/leads/[id]/stage", "PATCH", handlePATCH);
