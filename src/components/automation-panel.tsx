"use client";
import { GlassSelect } from "@/components/glass-select";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { stages, sources } from "@/lib/validation";
export default function AutomationPanel({
  rules,
  runs,
  users,
  demo,
}: {
  rules: { id: string; name: string; trigger: string; enabled: boolean; delayMinutes: number }[];
  runs: { id: string; state: string; attempts: number; runAt: string; rule: { name: string } }[];
  users: { id: string; name: string }[];
  demo: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(""),
    [trigger, setTrigger] = useState("CREATED"),
    [stage, setStage] = useState(""),
    [source, setSource] = useState(""),
    [min, setMin] = useState(""),
    [type, setType] = useState("TASK"),
    [text, setText] = useState(""),
    [userId, setUserId] = useState(""),
    [hours, setHours] = useState(24),
    [delay, setDelay] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [status, setStatus] = useState("");
  async function submit(data: unknown) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const r = await fetch("/api/v1/automations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const j = await r.json();
      if (!r.ok) throw Error(j.error?.message || "Request failed");
      setStatus("Saved / processed successfully");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <section className="card p-5">
        <h2 className="heading text-lg">Create an automation</h2>
        <p className="muted text-sm mt-2">
          When a lead is created or changes stage, evaluate conditions and queue a durable action.
        </p>
        <form
          className="grid sm:grid-cols-2 gap-4 mt-5"
          onSubmit={(e) => {
            e.preventDefault();
            void submit({
              kind: "save",
              value: {
                name,
                trigger,
                condition: {
                  stage: stage || undefined,
                  source: source || undefined,
                  minValueMinor: min ? Math.round(Number(min) * 100) : undefined,
                },
                action:
                  type === "TASK"
                    ? { type, title: text, dueHours: hours }
                    : type === "NOTE"
                      ? { type, body: text }
                      : type === "ASSIGN"
                        ? { type, userId }
                        : { type },
                delayMinutes: delay,
                enabled: true,
              },
            });
          }}
        >
          <label className="text-sm font-bold">
            Rule name
            <input
              className="field"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="text-sm font-bold">
            Trigger
            <GlassSelect
              className="field"
              value={trigger}
              onValueChange={(nextValue) => setTrigger(nextValue)}
            >
              <option value="CREATED">Lead created</option>
              <option value="STAGE_CHANGED">Stage changed</option>
            </GlassSelect>
          </label>
          <label className="text-sm font-bold">
            Stage condition
            <GlassSelect
              className="field"
              value={stage}
              onValueChange={(nextValue) => setStage(nextValue)}
            >
              <option value="">Any stage</option>
              {stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </GlassSelect>
          </label>
          <label className="text-sm font-bold">
            Source condition
            <GlassSelect
              className="field"
              value={source}
              onValueChange={(nextValue) => setSource(nextValue)}
            >
              <option value="">Any source</option>
              {sources.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </GlassSelect>
          </label>
          <label className="text-sm font-bold">
            Minimum lead value
            <input
              className="field"
              type="number"
              min="0"
              step="0.01"
              value={min}
              onChange={(e) => setMin(e.target.value)}
            />
          </label>
          <label className="text-sm font-bold">
            Delay in minutes
            <input
              className="field"
              type="number"
              min="0"
              max="43200"
              value={delay}
              onChange={(e) => setDelay(Number(e.target.value))}
            />
          </label>
          <label className="text-sm font-bold">
            Action
            <GlassSelect
              className="field"
              value={type}
              onValueChange={(nextValue) => setType(nextValue)}
            >
              <option value="TASK">Create follow-up</option>
              <option value="ASSIGN">Assign teammate</option>
              <option value="ROUND_ROBIN">Assign least-loaded teammate</option>
              <option value="NOTE">Add note</option>
            </GlassSelect>
          </label>
          {type === "TASK" || type === "NOTE" ? (
            <label className="text-sm font-bold">
              {type === "TASK" ? "Task title" : "Note"}
              <input
                className="field"
                required
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
          ) : type === "ASSIGN" ? (
            <label className="text-sm font-bold">
              Teammate
              <GlassSelect
                className="field"
                required
                value={userId}
                onValueChange={(nextValue) => setUserId(nextValue)}
              >
                <option value="">Choose</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </GlassSelect>
            </label>
          ) : null}
          {type === "TASK" && (
            <label className="text-sm font-bold">
              Follow-up due in hours
              <input
                className="field"
                type="number"
                value={hours}
                min="1"
                max="720"
                onChange={(e) => setHours(Number(e.target.value))}
              />
            </label>
          )}
          <button className="btn btn-primary" disabled={busy || demo}>
            Create rule
          </button>
        </form>
      </section>
      <section className="card p-5">
        <div className="flex justify-between flex-wrap gap-2">
          <h2 className="heading text-lg">Rules</h2>
          <button
            className="btn btn-secondary"
            disabled={busy || demo}
            onClick={() => void submit({ kind: "run" })}
          >
            Run due jobs
          </button>
        </div>
        {!rules.length && <p className="muted text-sm mt-3">No rules yet.</p>}
        {rules.map((r) => (
          <div key={r.id} className="flex justify-between gap-3 py-3 border-b">
            <div>
              <p className="font-bold">{r.name}</p>
              <p className="muted text-xs">
                {r.trigger} · {r.delayMinutes} min delay
              </p>
            </div>
            <button
              className="btn btn-secondary"
              disabled={busy || demo}
              onClick={() => void submit({ kind: "toggle", id: r.id, enabled: !r.enabled })}
            >
              {r.enabled ? "Disable" : "Enable"}
            </button>
          </div>
        ))}
      </section>
      <section className="card p-5">
        <h2 className="heading text-lg">Execution history</h2>
        {!runs.length && <p className="muted text-sm mt-3">No jobs yet.</p>}
        {runs.map((r) => (
          <div key={r.id} className="flex justify-between gap-3 border-b py-3 text-sm">
            <div>
              {r.rule.name}
              <p className="muted text-xs">
                {new Date(r.runAt).toLocaleString()} · {r.attempts} attempts
              </p>
            </div>
            <span className="pill bg-slate-100">{r.state}</span>
          </div>
        ))}
      </section>
      {error && (
        <p role="alert" className="text-rose-700">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="text-teal-700">
          {status}
        </p>
      )}
    </div>
  );
}
