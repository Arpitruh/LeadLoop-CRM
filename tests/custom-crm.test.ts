import { describe, expect, it } from "vitest";
import {
  STANDARD_PIPELINE,
  pipelineSchema,
  validateValues,
  fieldSchema,
  type FieldView,
} from "@/lib/custom-crm";
const field = (
  id: string,
  type: FieldView["type"],
  required = false,
  options: string[] = [],
): FieldView => ({ id, label: id, entity: "LEAD", type, required, options });
describe("custom CRM validation", () => {
  it("keeps reporting categories and unique stage identities", () => {
    expect(pipelineSchema.safeParse(STANDARD_PIPELINE).success).toBe(true);
    expect(
      pipelineSchema.safeParse({
        ...STANDARD_PIPELINE,
        stages: STANDARD_PIPELINE.stages.filter((s) => s.status !== "WON"),
      }).success,
    ).toBe(false);
    expect(
      pipelineSchema.safeParse({
        ...STANDARD_PIPELINE,
        stages: [...STANDARD_PIPELINE.stages, STANDARD_PIPELINE.stages[0]],
      }).success,
    ).toBe(false);
  });
  it("validates values, merges existing data and preserves false and zero", () => {
    const fields = [
      field("check", "CHECKBOX", true),
      field("amount", "CURRENCY", true),
      field("date", "DATE"),
      field("type", "SELECT", false, ["A", "B"]),
    ];
    expect(
      validateValues(fields, { check: false, amount: 0, date: "2026-11-28", type: "A" }),
    ).toEqual({ check: false, amount: 0, date: "2026-11-28", type: "A" });
    expect(
      validateValues(fields, { date: null }, { check: false, amount: 0, date: "2026-11-28" }),
    ).toEqual({ check: false, amount: 0 });
    expect(() => validateValues(fields, { check: false })).toThrow("amount is required");
    expect(() => validateValues(fields, { amount: 1.001 }, { check: false })).toThrow(
      "Invalid value",
    );
    expect(() => validateValues(fields, { type: "C" }, {}, false)).toThrow("Invalid value");
    expect(() => validateValues(fields, { date: "2026-02-30" }, {}, false)).toThrow(
      "Invalid value",
    );
    expect(() => validateValues(fields, { other: "X" }, {}, false)).toThrow("Unknown custom field");
  });
  it("rejects duplicate options and options on non-select fields", () => {
    expect(fieldSchema.safeParse(field("test", "SELECT", false, ["A", "A"])).success).toBe(false);
    expect(fieldSchema.safeParse(field("test", "TEXT", false, ["A"])).success).toBe(false);
  });
});
