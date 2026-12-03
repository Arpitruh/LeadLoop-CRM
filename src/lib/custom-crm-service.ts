import { tenantDb } from "@/lib/tenant-db";
import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/http";
import {
  validateValues,
  fieldSchema,
  pipelineSchema,
  STANDARD_PIPELINE,
  type FieldView,
  type PipelineView,
} from "@/lib/custom-crm";

type Db = Pick<Prisma.TransactionClient, "pipeline" | "customField">;
export async function getPipelines(
  businessId: string,
  db: Db = tenantDb(businessId),
): Promise<PipelineView[]> {
  const rows = await db.pipeline.findMany({ where: { businessId }, orderBy: { name: "asc" } });
  return [
    STANDARD_PIPELINE,
    ...rows.map((p) => ({ id: p.id, revision: p.revision, ...pipelineSchema.parse(p) })),
  ];
}
export async function resolveStage(
  businessId: string,
  pipelineId: string | null | undefined,
  stageId: string | undefined,
  db: Db = tenantDb(businessId),
) {
  const pipeline = (await getPipelines(businessId, db)).find((p) => p.id === (pipelineId ?? ""));
  if (!pipeline)
    throw new ApiError(400, "INVALID_PIPELINE", "Pipeline is not part of this workspace");
  const stage = stageId ? pipeline.stages.find((s) => s.id === stageId) : pipeline.stages[0];
  if (!stage) throw new ApiError(400, "INVALID_STAGE", "Stage is not part of the pipeline");
  return {
    pipeline,
    stage,
    data: {
      pipelineId: pipeline.id || null,
      pipelineStageId: pipeline.id ? stage.id : null,
      stage: stage.status,
    },
  };
}
export async function getFields(
  businessId: string,
  entity: "LEAD" | "CONTACT",
  db: Db = tenantDb(businessId),
): Promise<FieldView[]> {
  return (
    await db.customField.findMany({ where: { businessId, entity }, orderBy: { createdAt: "asc" } })
  ).map((f) => ({ id: f.id, ...fieldSchema.parse(f) }));
}

export function customFilter(
  fields: FieldView[],
  fieldId?: string | null,
  raw?: string | null,
): Prisma.LeadWhereInput {
  if (!fieldId || raw === undefined || raw === null || raw === "") return {};
  const field = fields.find((f) => f.id === fieldId);
  if (!field) throw new ApiError(400, "UNKNOWN_FIELD", "Unknown custom filter field");
  const value =
    field.type === "NUMBER" || field.type === "CURRENCY"
      ? Number(raw)
      : field.type === "CHECKBOX"
        ? raw === "true"
          ? true
          : raw === "false"
            ? false
            : raw
        : raw;
  validateValues([field], { [field.id]: value }, {}, false);
  const filter = { path: [field.id], equals: value };
  return field.entity === "CONTACT"
    ? { contact: { customValues: filter } }
    : { customValues: filter };
}
