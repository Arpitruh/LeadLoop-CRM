import { withApiMetrics } from "@/lib/api-metrics";
import { durableLimit } from "@/lib/durable-rate-limit";
import { z } from "zod";
import { createHash } from "node:crypto";
import { requireWorkspace, requireCapability } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { ApiError, fail, jsonBody, ok } from "@/lib/http";
import { createLeadRecord, visibleLeadWhere } from "@/lib/lead-service";
import { getFields, getPipelines } from "@/lib/custom-crm-service";
import { readValues, validateValues, type CustomValues, type FieldView } from "@/lib/custom-crm";
import { createLeadSchema, normalizePhone } from "@/lib/validation";
import { parseCsv, encodeCsv } from "@/lib/csv";
const schema = z.object({
  csv: z.string().max(28000),
  mapping: z.record(z.string().max(120), z.number().int().min(0).max(79)),
  pipelineId: z.string().max(100).optional(),
  preview: z.boolean().default(true),
});
function valueFor(field: FieldView, raw: string): CustomValues[string] {
  if (!raw.trim()) return null;
  if (field.type === "NUMBER" || field.type === "CURRENCY") return Number(raw);
  if (field.type === "CHECKBOX")
    return raw.toLowerCase() === "true" ? true : raw.toLowerCase() === "false" ? false : raw;
  return raw;
}
async function handleGET() {
  try {
    const c = await requireWorkspace();
    requireCapability(c, "importExport");
    requireRegularUser(c.user);
    const [leads, pipelines, leadFields, contactFields] = await Promise.all([
      c.db.lead.findMany({
        where: visibleLeadWhere(c.businessId, c.user.id, c.role),
        include: { contact: true },
        orderBy: { createdAt: "desc" },
        take: 5001,
      }),
      getPipelines(c.businessId),
      getFields(c.businessId, "LEAD"),
      getFields(c.businessId, "CONTACT"),
    ]);
    if (leads.length > 5000)
      throw new ApiError(400, "EXPORT_LIMIT", "Export supports up to 5,000 leads per workspace");
    const rows: unknown[][] = [
      [
        "name",
        "phone",
        "email",
        "title",
        "interest",
        "source",
        "valueMinor",
        "pipeline",
        "stage",
        ...leadFields.map((f) => "Lead: " + f.label),
        ...contactFields.map((f) => "Contact: " + f.label),
      ],
    ];
    for (const l of leads) {
      const p = pipelines.find((x) => x.id === (l.pipelineId ?? ""));
      rows.push([
        l.contact.name,
        l.contact.phoneE164,
        l.contact.email,
        l.title,
        l.interest,
        l.source,
        l.valueMinor,
        p?.name,
        p?.stages.find((s) => s.id === (l.pipelineStageId ?? l.stage))?.label,
        ...leadFields.map((f) => readValues(l.customValues)[f.id]),
        ...contactFields.map((f) => readValues(l.contact.customValues)[f.id]),
      ]);
    }
    return new Response(encodeCsv(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": "attachment; filename=leadloop-leads.csv",
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return fail(e);
  }
}
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireCapability(c, "importExport");
    requireRegularUser(c.user);
    await durableLimit("csv-import:" + c.businessId, 12, 60000);
    const input = schema.parse(await jsonBody(req));
    let rows: string[][];
    try {
      rows = parseCsv(input.csv);
    } catch (e) {
      throw new ApiError(400, "INVALID_CSV", e instanceof Error ? e.message : "Invalid CSV");
    }
    const fields = await getFields(c.businessId, "LEAD"),
      contacts = await getFields(c.businessId, "CONTACT");
    const business = await c.db.business.findUniqueOrThrow({ where: { id: c.businessId } });
    if (!(await getPipelines(c.businessId)).some((p) => p.id === (input.pipelineId ?? "")))
      throw new ApiError(400, "INVALID_PIPELINE", "Unknown pipeline");
    const allowed = new Set([
      "name",
      "phone",
      "email",
      "title",
      "interest",
      "source",
      "valueMinor",
      ...fields.map((f) => "lead:" + f.id),
      ...contacts.map((f) => "contact:" + f.id),
    ]);
    if (Object.entries(input.mapping).some(([key, i]) => !allowed.has(key) || i >= rows[0].length))
      throw new ApiError(400, "INVALID_MAPPING", "Invalid column mapping");
    const results = [];
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i],
        get = (key: string) => row[input.mapping[key]]?.trim() || "";
      try {
        const leadValues = Object.fromEntries(
          fields
            .filter((f) => input.mapping["lead:" + f.id] !== undefined)
            .map((f) => [f.id, valueFor(f, get("lead:" + f.id))]),
        );
        const contactValues = Object.fromEntries(
          contacts
            .filter((f) => input.mapping["contact:" + f.id] !== undefined)
            .map((f) => [f.id, valueFor(f, get("contact:" + f.id))]),
        );
        const data = createLeadSchema.parse({
          name: get("name"),
          phone: get("phone"),
          email: get("email"),
          title: get("title"),
          interest: get("interest"),
          source: get("source") || "OTHER",
          valueMinor: get("valueMinor") ? Number(get("valueMinor")) : undefined,
          pipelineId: input.pipelineId,
          customValues: leadValues,
          contactCustomValues: contactValues,
        });
        const phone = normalizePhone(data.phone);
        validateValues(fields, leadValues);
        const existing = phone
          ? await c.db.contact.findUnique({
              where: { businessId_phoneE164: { businessId: c.businessId, phoneE164: phone } },
            })
          : data.email
            ? await c.db.contact.findFirst({
                where: { businessId: c.businessId, email: data.email.toLowerCase() },
              })
            : null;
        validateValues(contacts, contactValues, {}, !existing);
        const key = "csv:" + createHash("sha256").update(JSON.stringify(data)).digest("hex");
        const result = input.preview
          ? undefined
          : await createLeadRecord({
              businessId: c.businessId,
              userId: c.user.id,
              input: data,
              currencyCode: business.currencyCode,
              externalSubmissionId: key,
              sourceDetail: "CSV_IMPORT",
            });
        results.push({
          row: i + 1,
          status: result?.duplicate ? "duplicate" : input.preview ? "valid" : "created",
          title: data.title,
        });
      } catch (e) {
        results.push({
          row: i + 1,
          status: "error",
          error:
            e instanceof z.ZodError
              ? e.issues[0]?.message
              : e instanceof ApiError
                ? e.message
                : "Invalid row or unable to import",
        });
      }
    }
    return ok({ results });
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/leads/csv", "GET", handleGET);
export const POST = withApiMetrics("/api/v1/leads/csv", "POST", handlePOST);
