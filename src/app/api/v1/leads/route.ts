import { withApiMetrics } from "@/lib/api-metrics";
import { hasCapability } from "@/lib/permissions";
import { requireSameOrigin } from "@/lib/origin";
import { requireWorkspace, assertAssignee } from "@/lib/tenant";
import { jsonBody, ok, fail, paramInt, ApiError } from "@/lib/http";
import { createLeadSchema, stages, sources } from "@/lib/validation";
import { getFields, getPipelines, customFilter } from "@/lib/custom-crm-service";
import { createLeadRecord, visibleLeadWhere } from "@/lib/lead-service";
import type { Prisma } from "@/generated/prisma/client";

async function handleGET(req: Request) {
  try {
    const c = await requireWorkspace();
    const p = new URL(req.url).searchParams;
    const page = paramInt(p.get("page"), 1, 100_000);
    const size = paramInt(p.get("size"), 20, 100);
    const q = p.get("q")?.trim().slice(0, 100);
    const stage = p.get("stage");
    const source = p.get("source");
    const assignee = p.get("assignee");
    const pipeline = p.get("pipeline"),
      field = p.get("field"),
      value = p.get("fieldValue");
    const custom = Boolean(field && value);
    const [pipelines, leadFields, contactFields] = await Promise.all([
      pipeline && pipeline !== "standard" ? getPipelines(c.businessId) : Promise.resolve([]),
      custom ? getFields(c.businessId, "LEAD") : Promise.resolve([]),
      custom ? getFields(c.businessId, "CONTACT") : Promise.resolve([]),
    ]);
    if (pipeline && pipeline !== "standard" && !pipelines.some((x) => x.id === pipeline))
      throw new ApiError(400, "INVALID_PIPELINE", "Unknown pipeline");
    const where: Prisma.LeadWhereInput = {
      ...visibleLeadWhere(c.businessId, c.user.id, c.role),
      ...(pipeline ? { pipelineId: pipeline === "standard" ? null : pipeline } : {}),
      ...customFilter([...leadFields, ...contactFields], field, value),
      ...(stage && stages.includes(stage as (typeof stages)[number])
        ? { stage: stage as (typeof stages)[number] }
        : {}),
      ...(source && sources.includes(source as (typeof sources)[number])
        ? { source: source as (typeof sources)[number] }
        : {}),
      ...(assignee && hasCapability(c.role, "assign")
        ? { assignedToId: assignee === "unassigned" ? null : assignee }
        : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { contact: { name: { contains: q, mode: "insensitive" } } },
              { contact: { phoneE164: { contains: q } } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      c.db.lead.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * size,
        take: size,
        include: { contact: true },
      }),
      c.db.lead.count({ where }),
    ]);
    return ok(items, 200, { page, size, total, pages: Math.ceil(total / size) });
  } catch (e) {
    return fail(e);
  }
}
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const input = createLeadSchema.parse(await jsonBody(req));
    if (!hasCapability(c.role, "assign") && input.assignedToId && input.assignedToId !== c.user.id)
      throw new ApiError(403, "FORBIDDEN", "Staff cannot assign leads to teammates");
    if (input.assignedToId) await assertAssignee(c, input.assignedToId);
    const business = await c.db.business.findUniqueOrThrow({ where: { id: c.businessId } });
    const lead = await createLeadRecord({
      businessId: c.businessId,
      userId: c.user.id,
      input,
      currencyCode: business.currencyCode,
    });
    return ok(lead, 201);
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/leads", "GET", handleGET);
export const POST = withApiMetrics("/api/v1/leads", "POST", handlePOST);
