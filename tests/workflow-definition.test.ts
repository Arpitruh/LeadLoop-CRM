import { describe, expect, it } from "vitest";
import {
  actionSchema,
  conditionSchema,
  evaluateConditions,
  ruleSchema,
  workflowSteps,
  workflowTemplates,
} from "@/lib/automation-definition";

const lead = {
  id: "l",
  businessId: "b",
  stage: "CONTACTED",
  source: "REFERRAL",
  valueMinor: 10000,
  currencyCode: "INR",
  assignedToId: "u",
};
describe("workflow definitions", () => {
  it("accepts legacy single actions and condition defaults", () => {
    const action = { type: "TASK", title: "Call", dueHours: 24 };
    expect(workflowSteps(actionSchema.parse(action))).toEqual([action]);
    expect(conditionSchema.parse({})).toEqual({ match: "ALL" });
    expect(evaluateConditions(conditionSchema.parse({}), lead).matched).toBe(true);
  });
  it("matches AND, OR, assigned and currency-aware minimum values", () => {
    const checks = {
      stage: "CONTACTED",
      source: "OTHER",
      minValueMinor: 10000,
      currencyCode: "INR",
      assignment: "ASSIGNED",
    } as const;
    expect(evaluateConditions({ ...checks, match: "ALL" }, lead).matched).toBe(false);
    expect(evaluateConditions({ ...checks, match: "ANY" }, lead).matched).toBe(true);
    expect(evaluateConditions({ ...checks, source: "REFERRAL", match: "ALL" }, lead).matched).toBe(
      true,
    );
    expect(
      evaluateConditions({ match: "ALL", minValueMinor: 10000, currencyCode: "USD" }, lead).matched,
    ).toBe(false);
    expect(evaluateConditions({ match: "ALL", minValueMinor: 10001 }, lead).matched).toBe(false);
    expect(
      evaluateConditions(
        { match: "ALL", assignment: "UNASSIGNED" },
        { ...lead, assignedToId: null },
      ).matched,
    ).toBe(true);
  });
  it("bounds sequences, disallows nested actions and rejects missing submission fields", () => {
    const step = { type: "NOTE", body: "Hello" };
    expect(actionSchema.safeParse({ type: "SEQUENCE", steps: Array(6).fill(step) }).success).toBe(
      true,
    );
    for (const steps of [
      [],
      Array(7).fill(step),
      [{ type: "SEQUENCE", steps: [step] }],
      [{ type: "ADD_TAG", tagId: "" }],
      [{ type: "EMAIL_DRAFT", subject: "Hello", body: "" }],
    ]) {
      expect(actionSchema.safeParse({ type: "SEQUENCE", steps }).success).toBe(false);
    }
  });
  it("provides valid, disabled templates", () => {
    for (const { rule } of workflowTemplates) {
      expect(ruleSchema.parse(rule).enabled).toBe(false);
      expect(workflowSteps(rule.action).length).toBeGreaterThan(1);
    }
  });
});
