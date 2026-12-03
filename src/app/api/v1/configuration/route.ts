import { withApiMetrics } from "@/lib/api-metrics";
import { z } from "zod";
import { requireWorkspace, requireCapability } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { ApiError, fail, jsonBody, ok } from "@/lib/http";
import { fieldSchema, pipelineSchema } from "@/lib/custom-crm";
import { getFields, getPipelines } from "@/lib/custom-crm-service";

async function handleGET() {
  try {
    const c = await requireWorkspace();
    const [pipelines, leadFields, contactFields] = await Promise.all([
      getPipelines(c.businessId),
      getFields(c.businessId, "LEAD"),
      getFields(c.businessId, "CONTACT"),
    ]);
    return ok({ pipelines, leadFields, contactFields });
  } catch (e) {
    return fail(e);
  }
}
const action = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("pipeline"),
    id: z.string().optional(),
    revision: z.number().int().nonnegative().optional(),
    value: pipelineSchema,
  }),
  z.object({ kind: z.literal("field"), id: z.string().optional(), value: fieldSchema }),
]);
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    requireCapability(c, "configure");
    const input = action.parse(await jsonBody(req));
    const value = await c.db.$transaction(async (tx) => {
      // Serialize configuration writes per workspace, including the limits.
      await tx.$queryRaw`SELECT id FROM "Business" WHERE id = ${c.businessId} FOR UPDATE`;
      await tx.workspaceAudit.create({
        data: {
          businessId: c.businessId,
          actorId: c.user.id,
          action: "CONFIGURATION_" + input.kind.toUpperCase(),
          target: input.id ?? (input.kind === "pipeline" ? input.value.name : input.value.label),
        },
      });
      if (input.kind === "pipeline") {
        if (!input.id) {
          if ((await tx.pipeline.count({ where: { businessId: c.businessId } })) >= 10)
            throw new ApiError(400, "LIMIT", "Maximum 10 custom pipelines");
          return tx.pipeline.create({ data: { businessId: c.businessId, ...input.value } });
        }
        const old = await tx.pipeline.findFirst({
          where: { id: input.id, businessId: c.businessId },
        });
        if (!old) throw new ApiError(404, "NOT_FOUND", "Pipeline not found");
        if (old.revision !== input.revision)
          throw new ApiError(409, "CONFLICT", "Pipeline changed; refresh and try again");
        const before = pipelineSchema.parse(old).stages;
        // A saved stage's stable ID and reporting category cannot be removed or
        // changed. This preserves lead references and historical reports.
        if (
          before.some(
            (s) => !input.value.stages.some((n) => n.id === s.id && n.status === s.status),
          )
        )
          throw new ApiError(
            400,
            "STAGE_IN_USE",
            "Existing stages and reporting categories must be retained",
          );
        return tx.pipeline.update({
          where: { id: old.id },
          data: { ...input.value, revision: { increment: 1 } },
        });
      }
      if (!input.id) {
        if (
          (await tx.customField.count({
            where: { businessId: c.businessId, entity: input.value.entity },
          })) >= 30
        )
          throw new ApiError(400, "LIMIT", "Maximum 30 fields per entity");
        return tx.customField.create({ data: { businessId: c.businessId, ...input.value } });
      }
      const old = await tx.customField.findFirst({
        where: { id: input.id, businessId: c.businessId },
      });
      if (!old) throw new ApiError(404, "NOT_FOUND", "Field not found");
      const before = fieldSchema.parse(old);
      if (
        before.type !== input.value.type ||
        before.entity !== input.value.entity ||
        before.options.some((o) => !input.value.options.includes(o))
      )
        throw new ApiError(
          400,
          "FIELD_IN_USE",
          "Field type, entity and existing options cannot be changed",
        );
      return tx.customField.update({ where: { id: old.id }, data: input.value });
    });
    return ok(value, input.id ? 200 : 201);
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && e.code === "P2002")
      return fail(new ApiError(409, "DUPLICATE", "A configuration with that name already exists"));
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/configuration", "GET", handleGET);
export const POST = withApiMetrics("/api/v1/configuration", "POST", handlePOST);
