"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarClock, CheckCircle2, ExternalLink, RotateCcw, Search, X } from "lucide-react";
import {
  localDateTime,
  taskTypes,
  taskTypeNames,
  wallTimeToUtc,
  type CalendarTask,
  type CalendarTaskType,
} from "@/lib/calendar";
import type { SearchResult } from "@/lib/workspace-search";
import { TASKS_CHANGED } from "@/lib/task-notifications";

type SaveResult = { id: string; dueAt: string; type: CalendarTaskType; status: "OPEN" | "DONE" };
type LeadResult = { id: string; label: string; detail: string };
function LeadPicker({
  lead,
  onSelect,
  disabled,
}: {
  lead: LeadResult | null;
  onSelect: (lead: LeadResult | null) => void;
  disabled: boolean;
}) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{
    query: string;
    rows: LeadResult[];
    error?: string;
  } | null>(null);
  const q = query.trim();
  const current = result?.query === q ? result : null;
  useEffect(() => {
    if (lead || q.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/v1/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: q }),
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message ?? "Lead search failed");
        if (!controller.signal.aborted)
          setResult({
            query: q,
            rows: (data.data as SearchResult[])
              .filter((r) => r.kind === "lead")
              .map(({ id, label, detail }) => ({ id, label, detail })),
          });
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({
            query: q,
            rows: [],
            error: error instanceof Error ? error.message : "Search failed",
          });
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q, lead]);
  return (
    <div>
      <label className="label" htmlFor="calendar-lead-search">
        Linked lead
      </label>
      {lead ? (
        <div className="calendar-linked-lead">
          <div className="min-w-0">
            <p className="font-semibold text-sm truncate">{lead.label}</p>
            <p className="muted text-xs truncate">{lead.detail}</p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Change linked lead"
            disabled={disabled}
            onClick={() => {
              onSelect(null);
              setQuery("");
            }}
          >
            <X size={16} />
          </button>
        </div>
      ) : (
        <>
          <div className="calendar-lead-search">
            <Search size={16} />
            <input
              id="calendar-lead-search"
              className="field"
              value={query}
              disabled={disabled}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={100}
              placeholder="Search an opportunity or contact…"
            />
          </div>
          {q.length >= 2 && (
            <div className="calendar-lead-results">
              {!current && (
                <p className="muted text-xs p-3" role="status">
                  Searching leads…
                </p>
              )}
              {current?.error && (
                <p className="text-rose-700 text-xs p-3" role="alert">
                  {current.error}
                </p>
              )}
              {current && !current.error && !current.rows.length && (
                <p className="muted text-xs p-3">No matching leads.</p>
              )}
              {current?.rows.map((row) => (
                <button
                  type="button"
                  key={row.id}
                  disabled={disabled}
                  onClick={() => onSelect(row)}
                  className="calendar-lead-option"
                >
                  <strong className="truncate">{row.label}</strong>
                  <span className="muted text-xs truncate">{row.detail}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
export default function CalendarTaskEditor({
  task,
  day,
  timezone,
  userId,
  close,
  saved,
}: {
  task?: CalendarTask;
  day: string;
  timezone: string;
  userId: string;
  close: () => void;
  saved: (result: SaveResult) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [lead, setLead] = useState<LeadResult | null>(null);
  const [title, setTitle] = useState(task?.title ?? "");
  const [type, setType] = useState<CalendarTaskType>(task?.type ?? "CALL");
  const [when, setWhen] = useState(task ? localDateTime(task.dueAt, timezone) : day + "T09:00");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  async function save(status?: "OPEN" | "DONE") {
    if (busy) return;
    const dueAt = wallTimeToUtc(when, timezone);
    if (!status && !dueAt) {
      setError("Choose a valid date and time in the workspace timezone.");
      return;
    }
    if (!task && (!lead || title.trim().length < 2)) {
      setError("Choose a lead and enter a task title.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const path = task ? `/api/v1/tasks/${encodeURIComponent(task.id)}` : "/api/v1/tasks";
      const response = await fetch(path, {
        method: task ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          task
            ? status
              ? { status }
              : { dueAt }
            : { leadId: lead!.id, title: title.trim(), type, dueAt, assignedToId: userId },
        ),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error?.message ?? "Could not save follow-up");
      window.dispatchEvent(new Event(TASKS_CHANGED));
      saved(json.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save follow-up");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className="glass-dialog calendar-task-dialog"
      aria-label={task ? "Follow-up details" : "New follow-up"}
      onClose={close}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) ref.current?.close();
      }}
    >
      <div className="calendar-editor-header">
        <div className="min-w-0">
          <p className="small-section">Follow-up</p>
          <h2 className="heading text-xl mt-1 break-words">
            {task ? task.title : "Schedule a follow-up"}
          </h2>
        </div>
        <button
          type="button"
          className="icon-btn"
          disabled={busy}
          aria-label="Close follow-up details"
          onClick={() => ref.current?.close()}
        >
          <X size={20} />
        </button>
      </div>
      <form
        className="p-5 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {task ? (
          <div className="calendar-linked-lead">
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{task.contactName}</p>
              <p className="muted text-xs truncate">
                {task.leadTitle} · {task.assignee}
              </p>
            </div>
            <Link
              href={`/leads/${task.leadId}`}
              className="icon-btn"
              title="Open lead"
              aria-label="Open lead record"
            >
              <ExternalLink size={17} />
            </Link>
          </div>
        ) : (
          <>
            <LeadPicker lead={lead} onSelect={setLead} disabled={busy} />
            <div>
              <label className="label" htmlFor="calendar-title">
                Task title
              </label>
              <input
                id="calendar-title"
                className="field"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={180}
                minLength={2}
                required
                disabled={busy}
                placeholder="e.g. Confirm proposal"
              />
            </div>
            <div>
              <label className="label" htmlFor="calendar-task-type">
                Task type
              </label>
              <select
                id="calendar-task-type"
                className="field"
                value={type}
                onChange={(e) => setType(e.target.value as CalendarTaskType)}
                disabled={busy}
              >
                {taskTypes.map((t) => (
                  <option key={t} value={t}>
                    {taskTypeNames[t]}
                  </option>
                ))}
              </select>
            </div>
            <p className="muted text-xs">This follow-up will be assigned to you.</p>
          </>
        )}
        {task && (
          <div className="flex gap-2 flex-wrap">
            <span className="pill bg-slate-100 text-slate-700">{taskTypeNames[task.type]}</span>
            <span
              className={`pill ${task.status === "DONE" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}
            >
              {task.status === "DONE" ? "Completed" : "Open"}
            </span>
          </div>
        )}
        <div>
          <label className="label" htmlFor="calendar-due">
            Due date and time
          </label>
          <input
            id="calendar-due"
            className="field"
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            min="1970-01-01T00:00"
            max="2099-12-31T23:59"
            required
            disabled={busy}
          />
          <p className="muted text-xs mt-2 flex items-center gap-1">
            <CalendarClock size={14} /> Workspace time · {timezone}
          </p>
        </div>
        {error && (
          <p role="alert" className="text-rose-700 text-sm">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
          {task && (
            <button
              type="button"
              className="btn btn-secondary mr-auto"
              disabled={busy}
              onClick={() => void save(task.status === "DONE" ? "OPEN" : "DONE")}
            >
              {task.status === "DONE" ? <RotateCcw size={16} /> : <CheckCircle2 size={16} />}{" "}
              {task.status === "DONE" ? "Reopen task" : "Complete task"}
            </button>
          )}
          <button
            className="btn btn-primary"
            disabled={
              busy ||
              (!task && (!lead || title.trim().length < 2)) ||
              Boolean(task && when === localDateTime(task.dueAt, timezone))
            }
          >
            {busy ? "Saving…" : task ? "Reschedule" : "Create follow-up"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
