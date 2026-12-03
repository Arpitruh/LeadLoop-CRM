"use client";
import Link from "next/link";
import { Clock3, ExternalLink, History, RefreshCw, XCircle } from "lucide-react";
import { GlassSelect } from "@/components/glass-select";
import { actionSchema, stepDetail, stepLabels, workflowSteps } from "@/lib/automation-definition";
import type { RunState, RunView, WorkflowView } from "@/lib/automation-dashboard";
const colors: Record<string, string> = {
  PENDING: "bg-amber-50 text-amber-800",
  DONE: "bg-emerald-50 text-emerald-700",
  FAILED: "bg-rose-50 text-rose-700",
  CANCELLED: "bg-slate-100 text-slate-700",
};
const states: Record<string, string> = {
  PENDING: "Queued",
  DONE: "Completed",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};
export type HistoryFilter = { state: RunState | "all"; ruleId: string };
export default function WorkflowHistory({
  runs,
  rules,
  users,
  tags,
  filter,
  nextCursor,
  timezone,
  demo,
  busy,
  onFilter,
  onMore,
  onRefresh,
  onAction,
}: {
  runs: RunView[];
  rules: WorkflowView[];
  users: { id: string; name: string }[];
  tags: { id: string; name: string }[];
  filter: HistoryFilter;
  nextCursor: string | null;
  timezone: string;
  demo: boolean;
  busy: boolean;
  onFilter: (filter: HistoryFilter) => void;
  onMore: () => void;
  onRefresh: () => void;
  onAction: (kind: "cancelRun" | "retryRun", id: string) => void;
}) {
  const format = (date: string) =>
    new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timezone,
    }).format(new Date(date));
  return (
    <section className="card workflow-history" aria-label="Execution history">
      <header className="workflow-builder-top">
        <div className="flex flex-wrap justify-between items-start gap-2">
          <div>
            <h2 className="heading text-xl flex items-center gap-2">
              <History size={20} /> Execution history
            </h2>
            <p className="muted text-xs mt-2">
              Inspect queued and completed runs, retries and the saved action sequence. {timezone}
            </p>
          </div>
          <button className="btn btn-secondary" disabled={busy} onClick={onRefresh}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
        <div className="grid sm:grid-cols-2 gap-3 mt-4">
          <label className="workflow-field">
            Execution state
            <GlassSelect
              aria-label="Execution state"
              value={filter.state}
              disabled={busy}
              onValueChange={(v) => onFilter({ ...filter, state: v as HistoryFilter["state"] })}
            >
              <option value="all">All states</option>
              {Object.entries(states).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </GlassSelect>
          </label>
          <label className="workflow-field">
            Workflow filter
            <GlassSelect
              aria-label="Workflow filter"
              value={filter.ruleId}
              disabled={busy}
              onValueChange={(v) => onFilter({ ...filter, ruleId: v })}
            >
              <option value="">All workflows</option>
              {rules.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </GlassSelect>
          </label>
        </div>
      </header>
      {busy && !runs.length && (
        <div className="p-4 space-y-2" aria-label="Loading executions">
          <div className="skeleton h-16 rounded-lg" />
          <div className="skeleton h-16 rounded-lg" />
        </div>
      )}
      {!busy && !runs.length && (
        <div className="workflow-empty">
          <History size={27} />
          <h3 className="font-semibold">No executions</h3>
          <p className="muted text-sm">
            Run a matching lead event or change the filters to see execution history.
          </p>
        </div>
      )}
      <div className="workflow-executions">
        {runs.map((run) => {
          const parsed = actionSchema.safeParse(run.action),
            steps = parsed.success ? workflowSteps(parsed.data) : [];
          const rule = rules.find((r) => r.id === run.ruleId),
            canRetry = run.state === "FAILED" && rule?.enabled && !run.lead.deletedAt;
          return (
            <details className="workflow-run" key={run.id}>
              <summary>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-sm truncate">{run.ruleName ?? run.rule.name}</p>
                  <p className="muted text-xs truncate">
                    {run.lead.contact.name} · {run.lead.title}
                  </p>
                </div>
                <div className="text-right min-w-0">
                  <span className={"pill " + (colors[run.state] ?? "bg-slate-100")}>
                    {states[run.state] ?? run.state}
                  </span>
                  <p className="muted text-xs mt-1">
                    {steps.length} action{steps.length !== 1 ? "s" : ""} · {run.attempts} attempt
                    {run.attempts !== 1 ? "s" : ""}
                  </p>
                </div>
              </summary>
              <div className="workflow-run-detail">
                <div className="flex flex-wrap gap-2 justify-between items-center">
                  <p className="text-xs muted flex items-center gap-1">
                    <Clock3 size={14} /> Queued {format(run.createdAt)}
                  </p>
                  {run.lead.deletedAt ? (
                    <span className="text-xs muted">Lead archived</span>
                  ) : (
                    <Link
                      href={"/leads/" + encodeURIComponent(run.leadId)}
                      className="btn btn-secondary text-xs"
                    >
                      <ExternalLink size={14} /> Open lead
                    </Link>
                  )}
                </div>
                <p className="text-xs muted">
                  {run.state === "PENDING"
                    ? "Next scheduled attempt"
                    : run.state === "FAILED"
                      ? "Last scheduled attempt"
                      : "Scheduled"}
                  : {format(run.runAt)}
                  {run.completedAt && " · Finished " + format(run.completedAt)}
                </p>
                {run.ruleRevision && (
                  <p className="text-xs muted">
                    Saved workflow revision: {format(run.ruleRevision)}
                  </p>
                )}
                {run.error && <p className="workflow-error text-xs">{run.error}</p>}
                <ol className="workflow-run-steps">
                  {steps.map((step, i) => (
                    <li key={i}>
                      <span className="workflow-step-number">{i + 1}</span>
                      <div className="min-w-0">
                        <p className="font-semibold text-xs">{stepLabels[step.type]}</p>
                        <p className="text-xs muted line-clamp-2 break-words">
                          {stepDetail(step, users, tags)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
                {!steps.length && (
                  <p className="text-xs muted">
                    This legacy run has an unsupported action definition.
                  </p>
                )}
                {run.state === "PENDING" && (
                  <button
                    className="btn btn-secondary text-xs"
                    disabled={busy || demo}
                    onClick={() => onAction("cancelRun", run.id)}
                  >
                    <XCircle size={14} /> Cancel pending run
                  </button>
                )}
                {run.state === "FAILED" && (
                  <>
                    <button
                      className="btn btn-secondary text-xs"
                      disabled={busy || demo || !canRetry}
                      onClick={() => onAction("retryRun", run.id)}
                    >
                      <RefreshCw size={14} /> Retry failed run
                    </button>
                    <p className="text-xs muted">
                      {canRetry
                        ? "Retries the original snapshot with a fresh attempt budget."
                        : "Enable the workflow and ensure the lead is active before retrying."}
                    </p>
                  </>
                )}
              </div>
            </details>
          );
        })}
      </div>
      {nextCursor && (
        <footer className="workflow-builder-footer">
          <span className="text-xs muted">{runs.length} runs loaded</span>
          <button className="btn btn-secondary" disabled={busy} onClick={onMore}>
            Load older runs
          </button>
        </footer>
      )}
    </section>
  );
}
