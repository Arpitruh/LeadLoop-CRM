"use client";
import { useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock3,
  GitBranch,
  History,
  Play,
  Plus,
  Search,
  Workflow,
  Zap,
} from "lucide-react";
import {
  ruleSchema,
  workflowSteps,
  workflowTemplates,
  triggerLabels,
  delayLabel,
  type WorkflowRule,
} from "@/lib/automation-definition";
import type { WorkflowDashboard, WorkflowView } from "@/lib/automation-dashboard";
import WorkflowEditor, {
  newWorkflow,
  type EditorModel,
  type PreviewLead,
  type PreviewResult,
} from "./workflow-editor";
import WorkflowHistory, { type HistoryFilter } from "./workflow-history";
import { useHydrated } from "@/lib/ui-preferences";
const endpoint = "/api/v1/automations";
export default function AutomationPanel({
  initial,
  workspaceId,
  userId,
  users,
  tags,
  leads,
  currencyCode,
  timezone,
  demo,
}: {
  initial: WorkflowDashboard;
  workspaceId: string;
  userId: string;
  users: { id: string; name: string }[];
  tags: { id: string; name: string }[];
  leads: PreviewLead[];
  currencyCode: string;
  timezone: string;
  demo: boolean;
}) {
  const [dashboard, setDashboard] = useState(initial);
  const [model, setModel] = useState<EditorModel>({ key: 0, rule: newWorkflow() });
  const sequence = useRef(0);
  const [tab, setTab] = useState<"builder" | "history">("builder"),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState<HistoryFilter>({ state: "all", ruleId: "" });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [status, setStatus] = useState("");
  const hydrated = useHydrated();
  const rules = dashboard.rules,
    counts = dashboard.counts;
  const active = rules.filter((r) => r.enabled).length;
  const filtered = rules.filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()));
  function selectRule(row: WorkflowView) {
    const parsed = ruleSchema.safeParse(row);
    if (!parsed.success) {
      setError("This workflow has an unsupported definition. Open a new workflow instead.");
      return;
    }
    setError("");
    setStatus("");
    setTab("builder");
    setModel({ key: ++sequence.current, id: row.id, revision: row.updatedAt, rule: parsed.data });
  }
  function newRule(rule: WorkflowRule = newWorkflow()) {
    setModel({ key: ++sequence.current, rule: structuredClone(rule) });
    setTab("builder");
    setStatus("");
    setError("");
  }
  async function request(payload: unknown) {
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...(payload as object), workspaceId }),
    });
    const result = await r.json();
    if (!r.ok) throw new Error(result.error?.message || "Request failed");
    return result.data;
  }
  async function fetchDashboard(nextFilter: HistoryFilter = filter, cursor?: string) {
    const p = new URLSearchParams();
    if (nextFilter.state !== "all") p.set("state", nextFilter.state);
    if (nextFilter.ruleId) p.set("ruleId", nextFilter.ruleId);
    if (cursor) p.set("cursor", cursor);
    const r = await fetch(endpoint + "?" + p.toString(), { cache: "no-store" });
    const result = await r.json();
    if (!r.ok) throw new Error(result.error?.message || "Could not load workflows");
    if (result.data.workspaceId !== workspaceId || result.data.userId !== userId)
      throw Error("Workspace changed. Refresh the page.");
    const data = result.data as WorkflowDashboard;
    setDashboard((old) => ({
      ...data,
      runs: cursor
        ? [...new Map([...old.runs, ...data.runs].map((x) => [x.id, x])).values()]
        : data.runs,
    }));
    return data;
  }
  async function act(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  async function save(rule: WorkflowRule) {
    await act(async () => {
      const result = await request({
        kind: "save",
        id: model.id,
        expectedUpdatedAt: model.revision,
        value: rule,
      });
      const data = await fetchDashboard();
      const saved = data.rules.find((r) => r.id === result.id);
      if (saved) selectRule(saved);
      setStatus("Workflow saved successfully.");
    });
  }
  async function preview(rule: WorkflowRule, leadId: string): Promise<PreviewResult> {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      return await request({ kind: "preview", leadId, value: rule });
    } finally {
      setBusy(false);
    }
  }
  function toggle(row: WorkflowView) {
    if (
      row.enabled &&
      !window.confirm(
        "Disable this workflow and cancel its pending jobs? Already executing jobs may finish.",
      )
    )
      return;
    void act(async () => {
      await request({
        kind: "toggle",
        id: row.id,
        enabled: !row.enabled,
        expectedUpdatedAt: row.updatedAt,
      });
      const data = await fetchDashboard();
      if (model.id === row.id) {
        const updated = data.rules.find((r) => r.id === row.id);
        if (updated) selectRule(updated);
      }
      setStatus(row.enabled ? "Workflow disabled. Pending jobs cancelled." : "Workflow enabled.");
    });
  }
  function runJobs() {
    if (
      !window.confirm(
        "Run up to ten due workflow jobs now? This can create tasks, notes, tags, drafts or reassign leads.",
      )
    )
      return;
    void act(async () => {
      const r = await request({ kind: "run" });
      await fetchDashboard();
      setStatus(
        `Processed: ${r.completed} completed, ${r.failed} failed attempts, ${r.cancelled} cancelled.`,
      );
    });
  }
  function historyAction(kind: "cancelRun" | "retryRun", id: string) {
    if (
      !window.confirm(
        kind === "cancelRun"
          ? "Cancel this pending run?"
          : "Requeue the failed run with its original actions?",
      )
    )
      return;
    void act(async () => {
      await request({ kind, id });
      await fetchDashboard();
      setStatus(kind === "cancelRun" ? "Pending run cancelled." : "Run requeued successfully.");
    });
  }
  function showHistory(next: HistoryFilter = { state: "all", ruleId: "" }) {
    setTab("history");
    setFilter(next);
    void act(async () => {
      await fetchDashboard(next);
    });
  }
  return (
    <div className="workflow-page space-y-4">
      <section className="workflow-metrics" aria-label="Workflow metrics">
        {[
          { label: "Active workflows", value: active, icon: Zap },
          { label: "Queued runs", value: counts.PENDING, icon: Clock3 },
          { label: "Successful runs", value: counts.DONE, icon: CheckCircle2 },
          { label: "Failed runs", value: counts.FAILED, icon: Activity },
        ].map((m, i) => (
          <div key={m.label} className="card workflow-metric">
            <span className={"workflow-metric-icon tone-" + i}>
              <m.icon size={18} />
            </span>
            <div className="min-w-0">
              <p className="muted text-xs">{m.label}</p>
              <p className="heading text-xl">{m.value.toLocaleString("en-IN")}</p>
            </div>
          </div>
        ))}
      </section>
      <div className="workflow-page-toolbar">
        <div className="flex flex-wrap gap-2">
          <button
            className={"btn " + (tab === "builder" ? "btn-primary" : "btn-secondary")}
            aria-pressed={tab === "builder"}
            disabled={busy || !hydrated}
            onClick={() => setTab("builder")}
          >
            <GitBranch size={16} /> Builder
          </button>
          <button
            className={"btn " + (tab === "history" ? "btn-primary" : "btn-secondary")}
            aria-pressed={tab === "history"}
            disabled={busy || !hydrated}
            onClick={() => showHistory(filter)}
          >
            <History size={16} /> Execution history
          </button>
        </div>
        <button
          className="btn btn-secondary"
          disabled={busy || demo || !hydrated}
          onClick={runJobs}
        >
          <Play size={16} /> Run due jobs
        </button>
      </div>
      {error && (
        <p role="alert" className="workflow-error">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="workflow-success">
          {status}
        </p>
      )}
      <div className={"workflow-layout" + (tab === "builder" ? "" : " workflow-hidden")}>
        <aside className="workflow-sidebar">
          <section className="card workflow-rules">
            <div className="workflow-sidebar-heading">
              <div>
                <h2 className="heading text-base">Workflows</h2>
                <p className="muted text-xs">{rules.length}/50 saved rules</p>
              </div>
              <button
                className="btn btn-primary"
                disabled={busy || !hydrated}
                onClick={() => newRule()}
              >
                <Plus size={15} /> New
              </button>
            </div>
            <div className="relative m-3">
              <Search size={15} className="field-icon muted" />
              <input
                className="field field-with-icon"
                placeholder="Find workflow…"
                aria-label="Search workflows"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {!filtered.length && <p className="muted text-xs p-4">No saved workflows found.</p>}
            <div className="workflow-rule-list">
              {filtered.map((row) => {
                const parsed = ruleSchema.safeParse(row);
                const stepCount = parsed.success ? workflowSteps(parsed.data.action).length : 0;
                return (
                  <div
                    key={row.id}
                    className={"workflow-rule-item" + (model.id === row.id ? " selected" : "")}
                  >
                    <button
                      className="workflow-rule-open"
                      disabled={busy || !hydrated}
                      onClick={() => selectRule(row)}
                      aria-label={"Edit " + row.name}
                    >
                      <span className="workflow-rule-icon">
                        <Workflow size={17} />
                      </span>
                      <span className="min-w-0">
                        <strong className="text-sm block break-words">{row.name}</strong>
                        <span className="text-xs muted">
                          {triggerLabels[row.trigger as WorkflowRule["trigger"]] ?? row.trigger} ·{" "}
                          {stepCount} action{stepCount !== 1 ? "s" : ""} ·{" "}
                          {delayLabel(row.delayMinutes)}
                        </span>
                      </span>
                      <ArrowRight size={14} className="ml-auto shrink-0 muted" />
                    </button>
                    <div className="workflow-rule-actions">
                      <span
                        className={
                          "pill " +
                          (row.enabled
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-700")
                        }
                      >
                        {row.enabled ? "Active" : "Disabled"}
                      </span>
                      <button
                        className="btn btn-secondary text-xs"
                        disabled={busy || demo || !hydrated}
                        onClick={() => toggle(row)}
                      >
                        {row.enabled ? "Disable" : "Enable"}
                      </button>
                      <button
                        className="icon-btn"
                        title="View executions"
                        aria-label={"View executions for " + row.name}
                        disabled={busy || !hydrated}
                        onClick={() => showHistory({ state: "all", ruleId: row.id })}
                      >
                        <History size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
          <section className="card workflow-templates">
            <h2 className="heading text-base">Start with a template</h2>
            <p className="muted text-xs mt-1">Load a ready-to-edit workflow.</p>
            {workflowTemplates.map((t) => (
              <button
                className="workflow-template"
                key={t.name}
                disabled={busy || !hydrated}
                onClick={() => newRule(t.rule)}
              >
                <div className="min-w-0">
                  <p className="font-semibold text-sm">{t.name}</p>
                  <p className="muted text-xs mt-1">{t.description}</p>
                </div>
                <ArrowRight size={16} className="shrink-0 muted" />
              </button>
            ))}
          </section>
        </aside>
        <WorkflowEditor
          key={model.key}
          model={model}
          users={users}
          tags={tags}
          leads={leads}
          currencyCode={currencyCode}
          demo={demo}
          busy={busy || !hydrated}
          onSave={save}
          onPreview={preview}
          onDuplicate={(rule) =>
            newRule({ ...rule, name: (rule.name + " (copy)").slice(0, 100), enabled: false })
          }
        />
      </div>
      {tab === "history" && (
        <WorkflowHistory
          runs={dashboard.runs}
          rules={rules}
          users={users}
          tags={tags}
          filter={filter}
          nextCursor={dashboard.nextCursor}
          timezone={timezone}
          demo={demo}
          busy={busy}
          onFilter={(next) => {
            setFilter(next);
            void act(async () => {
              await fetchDashboard(next);
            });
          }}
          onMore={() =>
            void act(async () => {
              if (dashboard.nextCursor) await fetchDashboard(filter, dashboard.nextCursor);
            })
          }
          onRefresh={() =>
            void act(async () => {
              await fetchDashboard();
            })
          }
          onAction={historyAction}
        />
      )}
    </div>
  );
}
