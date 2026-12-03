"use client";
import { useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  ArrowDown,
  Check,
  CircleAlert,
  Clock3,
  Copy,
  Filter,
  FlaskConical,
  GitBranch,
  Plus,
  Save,
  Zap,
} from "lucide-react";
import { GlassSelect } from "@/components/glass-select";
import WorkflowStepCard from "./workflow-step-card";
import {
  MAX_WORKFLOW_STEPS,
  asAction,
  blankStep,
  delayLabel,
  ruleSchema,
  triggerLabels,
  workflowSteps,
  type WorkflowRule,
  type WorkflowCondition,
} from "@/lib/automation-definition";
import { stages, sources } from "@/lib/validation";
import { stageName, sourceName, formatMoney } from "@/components/ui";
export type PreviewLead = {
  id: string;
  title: string;
  name: string;
  stage: string;
  source: string;
};
export type PreviewResult = {
  leadTitle: string;
  checks: { label: string; passed: boolean }[];
  matched: boolean;
  trigger: WorkflowRule["trigger"];
  delayMinutes: number;
  steps: { number: number; label: string }[];
};
export type EditorModel = { key: number; id?: string; revision?: string; rule: WorkflowRule };
const initialRule: WorkflowRule = {
  name: "",
  trigger: "CREATED",
  condition: { match: "ALL" },
  delayMinutes: 0,
  enabled: false,
  action: asAction([blankStep()]),
};
export const newWorkflow = () => structuredClone(initialRule);
function Connector() {
  return (
    <div className="workflow-connector" aria-hidden="true">
      <ArrowDown size={14} />
    </div>
  );
}
export default function WorkflowEditor({
  model,
  users,
  tags,
  leads,
  currencyCode,
  demo,
  busy,
  onSave,
  onDuplicate,
  onPreview,
}: {
  model: EditorModel;
  users: { id: string; name: string }[];
  tags: { id: string; name: string }[];
  leads: PreviewLead[];
  currencyCode: string;
  demo: boolean;
  busy: boolean;
  onSave: (value: WorkflowRule) => Promise<void>;
  onDuplicate: (value: WorkflowRule) => void;
  onPreview: (value: WorkflowRule, leadId: string) => Promise<PreviewResult>;
}) {
  const [rule, setRule] = useState(model.rule);
  const [steps, setSteps] = useState(() =>
    workflowSteps(model.rule.action).map((step, i) => ({ id: "step-" + i, step })),
  );
  const ids = useRef(steps.length);
  const [testLead, setTestLead] = useState(leads[0]?.id ?? "");
  const [preview, setPreview] = useState<{ key: string; result: PreviewResult } | null>(null);
  const [error, setError] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const value = { ...rule, action: asAction(steps.map((s) => s.step)) };
  const fingerprint = JSON.stringify([value, testLead]);
  const visiblePreview = preview?.key === fingerprint ? preview.result : null;
  function condition(patch: Partial<WorkflowCondition>) {
    setRule((r) => ({ ...r, condition: { ...r.condition, ...patch } }));
    setError("");
  }
  function move(from: number, to: number) {
    if (to < 0 || to >= steps.length || from === to) return;
    setSteps((old) => {
      const next = [...old];
      next.splice(to, 0, next.splice(from, 1)[0]);
      return next;
    });
  }
  function parsed() {
    const result = ruleSchema.safeParse(value);
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? "Complete all fields");
      return null;
    }
    setError("");
    return result.data;
  }
  async function save() {
    const data = parsed();
    if (!data) return;
    if (
      model.id &&
      model.rule.enabled &&
      !data.enabled &&
      !window.confirm(
        "Disable this workflow and cancel its pending jobs? Already executing jobs can finish.",
      )
    )
      return;
    await onSave(data);
  }
  async function test() {
    const data = parsed();
    if (!data || !testLead) return;
    try {
      setPreview({ key: fingerprint, result: await onPreview(data, testLead) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Preview failed");
    }
  }
  const conditionCount = [
    rule.condition.stage,
    rule.condition.source,
    rule.condition.minValueMinor !== undefined,
    rule.condition.assignment,
  ].filter(Boolean).length;
  return (
    <section className="card workflow-builder" aria-label="Visual workflow builder">
      <header className="workflow-builder-top">
        <div className="flex flex-wrap justify-between items-start gap-2">
          <div>
            <p className="workflow-eyebrow flex gap-1 items-center">
              <GitBranch size={14} /> Visual editor
            </p>
            <h2 className="heading text-xl">{model.id ? "Edit workflow" : "New workflow"}</h2>
            <p className="text-xs muted mt-1">
              A linear workflow with up to {MAX_WORKFLOW_STEPS} ordered actions.
            </p>
          </div>
          {model.id && (
            <button
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => onDuplicate(value)}
            >
              <Copy size={15} /> Duplicate
            </button>
          )}
        </div>
        <label className="workflow-field mt-3">
          Rule name
          <input
            className="field"
            maxLength={100}
            placeholder="e.g. Lead onboarding"
            value={rule.name}
            disabled={busy}
            onChange={(e) => setRule((r) => ({ ...r, name: e.target.value }))}
          />
        </label>
      </header>
      <div className="workflow-canvas">
        <section className="workflow-node trigger-node" aria-label="Workflow trigger">
          <div className="workflow-node-header">
            <span className="workflow-node-icon trigger-icon">
              <Zap size={19} />
            </span>
            <div>
              <p className="workflow-eyebrow">When</p>
              <h3 className="font-semibold text-sm">Trigger</h3>
            </div>
            <span className="pill bg-slate-100 ml-auto">Event</span>
          </div>
          <div className="workflow-node-fields">
            <label className="workflow-field workflow-field-wide">
              Trigger
              <GlassSelect
                aria-label="Trigger"
                value={rule.trigger}
                onValueChange={(v) =>
                  setRule((r) => ({ ...r, trigger: v as WorkflowRule["trigger"] }))
                }
                disabled={busy}
              >
                {Object.entries(triggerLabels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </GlassSelect>
            </label>
          </div>
        </section>
        <Connector />
        <section className="workflow-node condition-node" aria-label="Workflow conditions">
          <div className="workflow-node-header">
            <span className="workflow-node-icon condition-icon">
              <Filter size={18} />
            </span>
            <div>
              <p className="workflow-eyebrow">If</p>
              <h3 className="font-semibold text-sm">Conditions</h3>
            </div>
            <span className="pill bg-slate-100 ml-auto">
              {conditionCount ? conditionCount + " active" : "Always match"}
            </span>
          </div>
          <div className="workflow-node-fields">
            <label className="workflow-field">
              Match conditions
              <GlassSelect
                aria-label="Match conditions"
                value={rule.condition.match}
                onValueChange={(v) => condition({ match: v as "ALL" | "ANY" })}
                disabled={busy}
              >
                <option value="ALL">All (AND)</option>
                <option value="ANY">Any (OR)</option>
              </GlassSelect>
            </label>
            <label className="workflow-field">
              Stage condition
              <GlassSelect
                aria-label="Stage condition"
                value={rule.condition.stage ?? ""}
                disabled={busy}
                onValueChange={(v) =>
                  condition({ stage: (v || undefined) as WorkflowCondition["stage"] })
                }
              >
                <option value="">Any stage</option>
                {stages.map((s) => (
                  <option key={s} value={s}>
                    {stageName[s]}
                  </option>
                ))}
              </GlassSelect>
            </label>
            <label className="workflow-field">
              Source condition
              <GlassSelect
                aria-label="Source condition"
                value={rule.condition.source ?? ""}
                disabled={busy}
                onValueChange={(v) =>
                  condition({ source: (v || undefined) as WorkflowCondition["source"] })
                }
              >
                <option value="">Any source</option>
                {sources.map((s) => (
                  <option key={s} value={s}>
                    {sourceName[s]}
                  </option>
                ))}
              </GlassSelect>
            </label>
            <label className="workflow-field">
              Assignment condition
              <GlassSelect
                aria-label="Assignment condition"
                value={rule.condition.assignment ?? ""}
                disabled={busy}
                onValueChange={(v) =>
                  condition({ assignment: (v || undefined) as WorkflowCondition["assignment"] })
                }
              >
                <option value="">Any assignment</option>
                <option value="ASSIGNED">Assigned</option>
                <option value="UNASSIGNED">Unassigned</option>
              </GlassSelect>
            </label>
            <label className="workflow-field workflow-field-wide">
              Minimum lead value ({rule.condition.currencyCode ?? currencyCode})
              <input
                className="field"
                type="number"
                min={0}
                max={20000000}
                step="0.01"
                placeholder="No minimum"
                value={
                  rule.condition.minValueMinor === undefined
                    ? ""
                    : rule.condition.minValueMinor / 100
                }
                disabled={busy}
                onChange={(e) =>
                  condition({
                    minValueMinor:
                      e.target.value === "" ? undefined : Math.round(Number(e.target.value) * 100),
                    currencyCode:
                      e.target.value === ""
                        ? undefined
                        : (rule.condition.currencyCode ?? currencyCode),
                  })
                }
              />
              {rule.condition.minValueMinor !== undefined && (
                <span className="text-xs muted">
                  {formatMoney(
                    rule.condition.minValueMinor,
                    rule.condition.currencyCode ?? currencyCode,
                  )}{" "}
                  minimum{!rule.condition.currencyCode && " · legacy rule (all currencies)"}
                </span>
              )}
            </label>
          </div>
          <p className="text-xs muted px-4 pb-3">
            Conditions are evaluated when the lead event occurs.
          </p>
        </section>
        <Connector />
        <section className="workflow-node wait-node" aria-label="Workflow delay">
          <div className="workflow-node-header">
            <span className="workflow-node-icon wait-icon">
              <Clock3 size={18} />
            </span>
            <div>
              <p className="workflow-eyebrow">Wait</p>
              <h3 className="font-semibold text-sm">Delay before actions</h3>
            </div>
            <span className="pill bg-slate-100 ml-auto">{delayLabel(rule.delayMinutes)}</span>
          </div>
          <div className="workflow-node-fields">
            <label className="workflow-field">
              Delay in minutes
              <input
                className="field"
                type="number"
                min={0}
                max={43200}
                step={1}
                value={rule.delayMinutes}
                disabled={busy}
                onChange={(e) => setRule((r) => ({ ...r, delayMinutes: Number(e.target.value) }))}
              />
            </label>
            <div className="workflow-presets">
              {[0, 60, 1440].map((m) => (
                <button
                  key={m}
                  className="btn btn-secondary text-xs"
                  type="button"
                  disabled={busy}
                  onClick={() => setRule((r) => ({ ...r, delayMinutes: m }))}
                >
                  {delayLabel(m)}
                </button>
              ))}
            </div>
          </div>
        </section>
        <DndContext
          id="workflow-steps"
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={({ active, over }) => {
            if (over && active.id !== over.id) {
              const a = steps.findIndex((s) => s.id === active.id),
                b = steps.findIndex((s) => s.id === over.id);
              if (a >= 0 && b >= 0) move(a, b);
            }
          }}
        >
          {steps.map((s, index) => (
            <div key={s.id}>
              <Connector />
              <WorkflowStepCard
                id={s.id}
                index={index}
                count={steps.length}
                step={s.step}
                users={users}
                tags={tags}
                disabled={busy}
                change={(step) =>
                  setSteps((old) => old.map((x) => (x.id === s.id ? { ...x, step } : x)))
                }
                move={(dir) => move(index, index + dir)}
                remove={() => setSteps((old) => old.filter((x) => x.id !== s.id))}
              />
            </div>
          ))}
        </DndContext>
        <Connector />
        <button
          className="workflow-add-node"
          disabled={busy || steps.length >= MAX_WORKFLOW_STEPS}
          onClick={() => {
            const id = "step-" + ids.current++;
            setSteps((old) => [...old, { id, step: blankStep() }]);
          }}
        >
          <Plus size={18} /> Add action{" "}
          <span className="muted text-xs">
            {steps.length}/{MAX_WORKFLOW_STEPS}
          </span>
        </button>
        <p className="text-xs muted text-center mt-3">
          Actions execute in order and commit together. Drag or use the arrow buttons to reorder.
        </p>
      </div>
      <section className="workflow-preview" aria-label="Test workflow">
        <div className="flex items-center gap-2">
          <span className="workflow-node-icon preview-icon">
            <FlaskConical size={17} />
          </span>
          <div>
            <h3 className="font-semibold text-sm">Test this workflow</h3>
            <p className="text-xs muted">
              Simulate a lead event; no jobs, tasks or messages are created.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-3 items-end">
          <label className="workflow-field flex-1 min-w-0">
            Lead to test
            <GlassSelect
              aria-label="Lead to test"
              value={testLead}
              disabled={busy || !leads.length}
              onValueChange={setTestLead}
            >
              <option value="">Choose a lead</option>
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} · {l.title} · {stageName[l.stage] ?? l.stage}
                </option>
              ))}
            </GlassSelect>
          </label>
          <button
            className="btn btn-secondary"
            disabled={busy || !testLead}
            onClick={() => void test()}
          >
            <FlaskConical size={15} /> Test workflow
          </button>
        </div>
        {visiblePreview && (
          <div className="workflow-preview-result" role="status">
            <p className="font-semibold flex items-center gap-2">
              {visiblePreview.matched ? (
                <Check size={17} className="text-teal-700" />
              ) : (
                <CircleAlert size={17} className="text-amber-700" />
              )}
              {visiblePreview.matched
                ? "Conditions matched — would queue"
                : "Conditions did not match"}
            </p>
            <p className="text-xs muted">
              {visiblePreview.leadTitle} · simulated{" "}
              {triggerLabels[visiblePreview.trigger].toLowerCase()}
            </p>
            {visiblePreview.checks.map((c, i) => (
              <p key={i} className="text-xs flex items-center gap-2">
                {c.passed ? (
                  <Check size={14} className="text-teal-700" />
                ) : (
                  <CircleAlert size={14} className="text-amber-700" />
                )}
                {c.label}
              </p>
            ))}
            {visiblePreview.matched && (
              <>
                <p className="text-xs muted">Delay: {delayLabel(visiblePreview.delayMinutes)}</p>
                <ol className="list-decimal list-inside text-xs">
                  {visiblePreview.steps.map((s) => (
                    <li key={s.number}>{s.label}</li>
                  ))}
                </ol>
              </>
            )}
            <p className="text-xs muted">
              Read-only simulation. It does not execute or verify future delivery.
            </p>
          </div>
        )}
      </section>
      {error && (
        <p role="alert" className="workflow-error">
          {error}
        </p>
      )}
      <footer className="workflow-builder-footer">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={rule.enabled}
            disabled={busy}
            onChange={(e) => setRule((r) => ({ ...r, enabled: e.target.checked }))}
          />{" "}
          Enable on save
        </label>
        <button className="btn btn-primary" disabled={busy || demo} onClick={() => void save()}>
          <Save size={16} />
          {model.id ? "Save workflow" : "Create rule"}
        </button>
        {demo && (
          <p className="text-xs muted w-full">
            Demo: explore and test workflows; saving and job execution are disabled.
          </p>
        )}
      </footer>
    </section>
  );
}
