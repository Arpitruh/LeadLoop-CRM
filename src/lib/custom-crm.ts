import { z } from "zod";
import { ApiError } from "@/lib/api-error";

export const statuses = ["NEW", "CONTACTED", "QUOTE_SENT", "WON", "LOST"] as const;
export const colors = ["sky", "violet", "amber", "emerald", "rose", "slate", "teal"] as const;
export const fieldTypes = ["TEXT", "NUMBER", "DATE", "SELECT", "CHECKBOX", "CURRENCY"] as const;
export const stageDefinition = z.object({
  id: z.string().min(1).max(80),
  label: z.string().trim().min(1).max(60),
  status: z.enum(statuses),
  color: z.enum(colors),
});
export const pipelineSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    stages: z.array(stageDefinition).min(3).max(20),
  })
  .superRefine(({ stages }, ctx) => {
    if (new Set(stages.map((s) => s.id)).size !== stages.length)
      ctx.addIssue({ code: "custom", message: "Stage IDs must be unique", path: ["stages"] });
    if (
      stages[0]?.status !== "NEW" ||
      !stages.some((s) => s.status === "WON") ||
      !stages.some((s) => s.status === "LOST")
    )
      ctx.addIssue({
        code: "custom",
        message: "Start with a New stage and include Won and Lost stages",
        path: ["stages"],
      });
  });
export type PipelineStage = z.infer<typeof stageDefinition>;
export type PipelineView = { id: string; name: string; stages: PipelineStage[]; revision: number };
export const STANDARD_PIPELINE: PipelineView = {
  id: "",
  name: "Standard sales",
  revision: 0,
  stages: [
    { id: "NEW", label: "New", status: "NEW", color: "sky" },
    { id: "CONTACTED", label: "Contacted", status: "CONTACTED", color: "violet" },
    { id: "QUOTE_SENT", label: "Quote sent", status: "QUOTE_SENT", color: "amber" },
    { id: "WON", label: "Won", status: "WON", color: "emerald" },
    { id: "LOST", label: "Lost", status: "LOST", color: "rose" },
  ],
};
export const fieldSchema = z
  .object({
    entity: z.enum(["LEAD", "CONTACT"]),
    label: z.string().trim().min(1).max(80),
    type: z.enum(fieldTypes),
    required: z.boolean().default(false),
    options: z.array(z.string().trim().min(1).max(100)).max(50).default([]),
  })
  .superRefine((field, ctx) => {
    if (
      field.type === "SELECT" &&
      (!field.options.length || new Set(field.options).size !== field.options.length)
    )
      ctx.addIssue({ code: "custom", message: "Dropdowns need unique options", path: ["options"] });
    if (field.type !== "SELECT" && field.options.length)
      ctx.addIssue({ code: "custom", message: "Only dropdowns have options", path: ["options"] });
  });
export type FieldView = z.infer<typeof fieldSchema> & { id: string };
export const customValuesSchema = z
  .record(
    z.string().min(1).max(100),
    z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]),
  )
  .refine((v) => Object.keys(v).length <= 60, "Too many custom fields");
export type CustomValues = z.infer<typeof customValuesSchema>;
export function readValues(value: unknown): CustomValues {
  return customValuesSchema.safeParse(value).data ?? {};
}
export function validateValues(
  definitions: FieldView[],
  incoming: CustomValues,
  existing: CustomValues = {},
  enforceRequired = true,
): CustomValues {
  const allowed = new Map(definitions.map((f) => [f.id, f]));
  const result = { ...existing };
  for (const [id, value] of Object.entries(incoming)) {
    const field = allowed.get(id);
    if (!field) throw new ApiError(400, "UNKNOWN_FIELD", "Unknown custom field");
    if (value === null || value === "") {
      delete result[id];
      continue;
    }
    const valid =
      field.type === "TEXT"
        ? typeof value === "string" && value.trim().length > 0
        : field.type === "NUMBER"
          ? typeof value === "number" && Number.isFinite(value)
          : field.type === "CURRENCY"
            ? typeof value === "number" &&
              Number.isFinite(value) &&
              Math.abs(value) <= 20_000_000 &&
              Math.abs(value * 100 - Math.round(value * 100)) < 0.000001
            : field.type === "CHECKBOX"
              ? typeof value === "boolean"
              : field.type === "SELECT"
                ? typeof value === "string" && field.options.includes(value)
                : typeof value === "string" && z.iso.date().safeParse(value).success;
    if (!valid) throw new ApiError(400, "INVALID_FIELD", `Invalid value for ${field.label}`);
    result[id] = value;
  }
  if (enforceRequired)
    for (const f of definitions)
      if (
        f.required &&
        (result[f.id] === undefined || result[f.id] === null || result[f.id] === "")
      )
        throw new ApiError(400, "REQUIRED_FIELD", `${f.label} is required`);
  return result;
}
