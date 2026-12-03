import { z } from "zod";
import { stages, sources, types } from "@/lib/validation";

export const MAX_WORKFLOW_STEPS = 6;
export const triggerSchema = z.enum(["CREATED", "STAGE_CHANGED"]);
export const conditionSchema = z.object({
  match: z.enum(["ALL", "ANY"]).default("ALL"),
  stage: z.enum(stages).optional(),
  source: z.enum(sources).optional(),
  minValueMinor: z.number().int().min(0).max(2_000_000_000).optional(),
  currencyCode: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  assignment: z.enum(["ASSIGNED", "UNASSIGNED"]).optional(),
});
export const stepSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("TASK"),
    title: z.string().trim().min(2).max(180),
    dueHours: z.number().int().min(1).max(720),
    taskType: z.enum(types).optional(),
  }),
  z.object({ type: z.literal("ASSIGN"), userId: z.string().min(1).max(200) }),
  z.object({ type: z.literal("ROUND_ROBIN") }),
  z.object({ type: z.literal("NOTE"), body: z.string().trim().min(1).max(1000) }),
  z.object({ type: z.literal("ADD_TAG"), tagId: z.string().min(1).max(200) }),
  z.object({
    type: z.literal("EMAIL_DRAFT"),
    subject: z.string().trim().min(1).max(180),
    body: z.string().trim().min(1).max(4000),
  }),
]);
export const actionSchema = z.union([
  stepSchema,
  z.object({
    type: z.literal("SEQUENCE"),
    steps: z.array(stepSchema).min(1).max(MAX_WORKFLOW_STEPS),
  }),
]);
export const ruleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  trigger: triggerSchema,
  condition: conditionSchema,
  action: actionSchema,
  delayMinutes: z.number().int().min(0).max(43200).default(0),
  enabled: z.boolean().default(true),
});
export type WorkflowStep = z.infer<typeof stepSchema>;
export type WorkflowAction = z.infer<typeof actionSchema>;
export type WorkflowRule = z.infer<typeof ruleSchema>;
export type WorkflowCondition = z.infer<typeof conditionSchema>;
export type WorkflowLead = {
  id: string;
  businessId: string;
  stage: string;
  source: string;
  valueMinor: number | null;
  currencyCode?: string;
  assignedToId?: string | null;
};
export function workflowSteps(action: WorkflowAction): WorkflowStep[] {
  return action.type === "SEQUENCE" ? action.steps : [action];
}
export function asAction(steps: WorkflowStep[]): WorkflowAction {
  return { type: "SEQUENCE", steps };
}
export function evaluateConditions(condition: WorkflowCondition, lead: WorkflowLead) {
  const checks: { label: string; passed: boolean }[] = [];
  if (condition.stage)
    checks.push({ label: "Stage is " + condition.stage, passed: lead.stage === condition.stage });
  if (condition.source)
    checks.push({
      label: "Source is " + condition.source,
      passed: lead.source === condition.source,
    });
  if (condition.minValueMinor !== undefined)
    checks.push({
      label:
        "Minimum lead value" + (condition.currencyCode ? " (" + condition.currencyCode + ")" : ""),
      passed:
        (lead.valueMinor ?? 0) >= condition.minValueMinor &&
        (!condition.currencyCode || lead.currencyCode === condition.currencyCode),
    });
  if (condition.assignment)
    checks.push({
      label: condition.assignment === "ASSIGNED" ? "Lead assigned" : "Lead unassigned",
      passed: condition.assignment === "ASSIGNED" ? Boolean(lead.assignedToId) : !lead.assignedToId,
    });
  return {
    checks,
    matched:
      checks.length === 0 ||
      (condition.match === "ANY" ? checks.some((c) => c.passed) : checks.every((c) => c.passed)),
  };
}
export const stepLabels: Record<WorkflowStep["type"], string> = {
  TASK: "Create follow-up",
  ASSIGN: "Assign teammate",
  ROUND_ROBIN: "Assign least-loaded teammate",
  NOTE: "Add note",
  ADD_TAG: "Apply tag",
  EMAIL_DRAFT: "Create email draft",
};
export const triggerLabels: Record<WorkflowRule["trigger"], string> = {
  CREATED: "Lead created",
  STAGE_CHANGED: "Stage changed",
};
export function stepDetail(
  step: WorkflowStep,
  users: { id: string; name: string }[] = [],
  tags: { id: string; name: string }[] = [],
) {
  switch (step.type) {
    case "TASK":
      return step.title + " · Due in " + step.dueHours + "h";
    case "NOTE":
      return step.body;
    case "ASSIGN":
      return users.find((u) => u.id === step.userId)?.name ?? "Unavailable teammate";
    case "ROUND_ROBIN":
      return "Staff or manager with fewest open leads";
    case "ADD_TAG":
      return tags.find((t) => t.id === step.tagId)?.name ?? "Unavailable tag";
    case "EMAIL_DRAFT":
      return step.subject + " · Saved only, not sent";
  }
}
export function delayLabel(minutes: number) {
  return minutes === 0
    ? "Immediately"
    : minutes % 1440 === 0
      ? minutes / 1440 + "d"
      : minutes % 60 === 0
        ? minutes / 60 + "h"
        : minutes + "m";
}
export function blankStep(type: WorkflowStep["type"] = "TASK"): WorkflowStep {
  switch (type) {
    case "TASK":
      return { type, title: "", dueHours: 24, taskType: "CALL" };
    case "ASSIGN":
      return { type, userId: "" };
    case "ROUND_ROBIN":
      return { type };
    case "NOTE":
      return { type, body: "" };
    case "ADD_TAG":
      return { type, tagId: "" };
    case "EMAIL_DRAFT":
      return { type, subject: "", body: "" };
  }
}
export const workflowTemplates: { name: string; description: string; rule: WorkflowRule }[] = [
  {
    name: "New lead onboarding",
    description: "Distribute leads and create a discovery task.",
    rule: {
      name: "New lead onboarding",
      trigger: "CREATED",
      condition: { match: "ALL" },
      delayMinutes: 0,
      enabled: false,
      action: asAction([
        { type: "ROUND_ROBIN" },
        { type: "TASK", title: "Schedule discovery call", dueHours: 24, taskType: "CALL" },
        { type: "NOTE", body: "Lead enrolled in onboarding workflow." },
      ]),
    },
  },
  {
    name: "Proposal follow-up",
    description: "Prepare a follow-up and an editable email draft.",
    rule: {
      name: "Proposal follow-up",
      trigger: "STAGE_CHANGED",
      condition: { match: "ALL", stage: "QUOTE_SENT" },
      delayMinutes: 60,
      enabled: false,
      action: asAction([
        {
          type: "TASK",
          title: "Review the proposal with the customer",
          dueHours: 48,
          taskType: "EMAIL",
        },
        {
          type: "EMAIL_DRAFT",
          subject: "Following up on your proposal",
          body: "Hello, I wanted to check whether you have any questions about the proposal or would like to discuss the next steps.",
        },
      ]),
    },
  },
  {
    name: "Welcome new website leads",
    description: "Record the enquiry and schedule a response.",
    rule: {
      name: "Welcome website leads",
      trigger: "CREATED",
      condition: { match: "ALL", source: "WEBSITE_FORM" },
      delayMinutes: 0,
      enabled: false,
      action: asAction([
        { type: "NOTE", body: "New website enquiry received." },
        { type: "TASK", title: "Respond to website enquiry", dueHours: 2, taskType: "CALL" },
      ]),
    },
  },
];
