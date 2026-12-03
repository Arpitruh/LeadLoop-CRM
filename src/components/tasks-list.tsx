"use client";
import { useState } from "react";
import { TASKS_CHANGED } from "@/lib/task-notifications";
import Link from "next/link";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { formatDate, Empty } from "@/components/ui";
type Task = {
  id: string;
  title: string;
  status: string;
  dueAt: string | Date;
  leadId: string;
  lead: { title: string; contact: { name: string } };
};
export default function TasksList({ initial, timezone }: { initial: Task[]; timezone: string }) {
  const [tasks, setTasks] = useState(initial);
  const [view, setView] = useState<"open" | "done" | "all">("open");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const rows = tasks.filter(
    (t) => view === "all" || t.status === (view === "open" ? "OPEN" : "DONE"),
  );
  const [today] = useState(() => Date.now());
  async function toggle(t: Task) {
    setBusy(t.id);
    setError("");
    const old = [...tasks];
    const status = t.status === "DONE" ? "OPEN" : "DONE";
    setTasks((list) => list.map((x) => (x.id === t.id ? { ...x, status } : x)));
    try {
      const r = await fetch(`/api/v1/tasks/${t.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const x = await r.json();
      if (!r.ok) throw new Error(x.error?.message || "Could not update task");
      window.dispatchEvent(new Event(TASKS_CHANGED));
    } catch (e) {
      setTasks(old);
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="card overflow-hidden">
      <div className="p-5 border-b border-slate-100 flex gap-2 flex-wrap">
        {(["open", "done", "all"] as const).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`btn ${view === v ? "btn-primary" : "btn-secondary"}`}
          >
            {v === "open" ? "Open tasks" : v === "done" ? "Completed" : "All tasks"}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-rose-700 text-sm p-4">
          {error}
        </p>
      )}
      {rows.length ? (
        <div className="divide-y divide-slate-100">
          {rows.map((t) => (
            <div key={t.id} className="p-5 flex items-center gap-4">
              <button
                aria-label={t.status === "DONE" ? "Reopen task" : "Complete task"}
                disabled={busy === t.id}
                onClick={() => toggle(t)}
                className={`h-10 w-10 rounded-xl flex items-center justify-center ${t.status === "DONE" ? "bg-emerald-50 text-teal-700" : "bg-slate-100 text-slate-500"}`}
              >
                {t.status === "DONE" ? <RotateCcw size={18} /> : <CheckCircle2 size={18} />}
              </button>
              <div className="flex-1 min-w-0">
                <Link className="font-bold text-sm hover:text-teal-700" href={`/leads/${t.leadId}`}>
                  {t.title}
                </Link>
                <p className="text-xs muted mt-1 truncate">
                  {t.lead.contact.name} · {t.lead.title}
                </p>
              </div>
              <div className="text-right">
                <p
                  className={`text-xs font-semibold ${t.status === "OPEN" && new Date(t.dueAt).getTime() < today ? "text-rose-700" : "text-slate-600"}`}
                >
                  {formatDate(t.dueAt, timezone)}
                </p>
                <p className="text-[11px] muted mt-1">
                  {t.status === "DONE"
                    ? "Completed"
                    : new Date(t.dueAt).getTime() < today
                      ? "Overdue"
                      : "Upcoming"}
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title="No tasks here"
          description="Add a follow-up task from any lead's detail page."
          href="/leads"
          label="Explore leads"
        />
      )}
    </div>
  );
}
