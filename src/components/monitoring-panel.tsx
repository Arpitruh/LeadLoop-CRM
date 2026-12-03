"use client";
import ScrollRegion from "@/components/scroll-region";
import { useState } from "react";
import { Activity, Clock3, Database, AlertTriangle, RefreshCw, Server } from "lucide-react";
import type { MonitoringSnapshot } from "@/lib/monitoring";
const fmt = (value: number) => new Intl.NumberFormat("en-IN").format(value);
const time = (iso: string | null) =>
  iso ? new Date(iso).toISOString().replace("T", " ").slice(0, 19) + " UTC" : "—";
const workers = { automation: "Automations & email scheduler", webhooks: "Webhook scheduler" };
export default function MonitoringPanel({ initial }: { initial: MonitoringSnapshot }) {
  const [data, setData] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [query, setQuery] = useState(""),
    [errorsOnly, setErrorsOnly] = useState(false);
  async function load(hours: 24 | 168, fresh = false) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(
        "/api/v1/monitoring?range=" + (hours === 24 ? "24h" : "7d") + (fresh ? "&fresh=1" : ""),
        { cache: "no-store" },
      );
      const j = await r.json();
      if (!r.ok) throw Error(j.error?.message || "Unable to refresh monitoring");
      setData(j.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to refresh monitoring");
    } finally {
      setBusy(false);
    }
  }
  const totals = data.summary;
  const cards = [
    {
      label: "Observed API requests",
      value: fmt(totals.requests),
      sub: "Selected authenticated endpoints",
      icon: Activity,
      shade: "bg-teal-50 text-teal-800",
    },
    {
      label: "Average handler latency",
      value: totals.averageMs === null ? "—" : fmt(totals.averageMs) + " ms",
      sub: "Excludes network and metric writes",
      icon: Clock3,
      shade: "bg-sky-50 text-sky-800",
    },
    {
      label: "Approximate P95",
      value: totals.p95 ?? "—",
      sub: "Histogram upper bound",
      icon: Clock3,
      shade: "bg-violet-50 text-violet-800",
    },
    {
      label: "Server errors (5xx)",
      value: fmt(totals.serverErrors),
      sub:
        totals.serverErrorRate === null
          ? "No requests"
          : totals.serverErrorRate + "% of observed requests",
      icon: AlertTriangle,
      shade: "bg-rose-50 text-rose-800",
    },
  ];
  const max = Math.max(1, ...data.trend.map((t) => t.requests));
  const rows = data.routes.filter(
    (r) =>
      (!errorsOnly || r.serverErrors > 0) &&
      (r.route + " " + r.method).toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className="space-y-5 min-w-0">
      {data.demo && (
        <p className="rounded-xl bg-amber-50 text-amber-900 p-3 text-sm">
          Demo monitoring uses fictional API metrics and worker heartbeats; the database probe is
          live. No visitor traffic is persisted as telemetry.
        </p>
      )}
      <section className="card p-4 sm:p-5 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
              Operations center
            </p>
            <h2 className="heading text-lg mt-1">API performance</h2>
            <p className="muted text-xs mt-1">
              Observed authenticated API handlers only. Time buckets use UTC; the current hour is
              partial.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              aria-pressed={data.hours === 24}
              className={data.hours === 24 ? "btn btn-primary" : "btn btn-secondary"}
              disabled={busy}
              onClick={() => void load(24)}
            >
              Last 24h
            </button>
            <button
              aria-pressed={data.hours === 168}
              className={data.hours === 168 ? "btn btn-primary" : "btn btn-secondary"}
              disabled={busy}
              onClick={() => void load(168)}
            >
              Last 7 days
            </button>
            <button
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => void load(data.hours, true)}
            >
              <RefreshCw size={15} /> Refresh health
            </button>
          </div>
        </div>
        <p className="text-xs muted mt-3">
          Snapshot {time(data.generatedAt)} · aggregate cache up to 15 seconds.{" "}
          {busy ? "Refreshing…" : ""}
        </p>
        {error && (
          <p className="text-sm text-rose-700 mt-2" role="alert">
            {error}
          </p>
        )}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mt-4">
          {cards.map((c) => (
            <div key={c.label} className="rounded-xl border border-slate-200 p-3 min-w-0">
              <div className={"w-9 h-9 rounded-lg flex items-center justify-center " + c.shade}>
                <c.icon size={18} />
              </div>
              <p className="text-xs muted mt-3">{c.label}</p>
              <p className="heading text-xl mt-1 break-words">{c.value}</p>
              <p className="text-[11px] muted mt-2">{c.sub}</p>
            </div>
          ))}
        </div>
        <div className="grid sm:grid-cols-3 gap-2 mt-3">
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs muted">Client errors (4xx)</p>
            <strong>{fmt(totals.clientErrors)}</strong>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs muted">Maximum handler latency</p>
            <strong>{totals.requests ? fmt(totals.maxMs) + " ms" : "—"}</strong>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs muted">Last observed 5xx</p>
            <strong className="text-sm break-words">{time(totals.lastServerErrorAt)}</strong>
          </div>
        </div>
      </section>
      <div className="grid xl:grid-cols-2 gap-5 min-w-0">
        <section className="card p-4 sm:p-5 min-w-0">
          <h2 className="heading text-lg">Request & error trend</h2>
          <p className="text-xs muted mt-1">
            {data.hours === 24 ? "Hourly" : "Daily"} request totals. Red segments are 5xx errors;
            hover over a bar for its exact totals.
          </p>
          <div className="flex gap-3 flex-wrap text-xs mt-3">
            <span className="text-teal-800">■ Other responses</span>
            <span className="text-rose-700">■ 5xx</span>
          </div>
          <div className="space-y-2 mt-4 max-h-72 overflow-y-auto">
            {data.trend.map((t) => (
              <div
                key={t.label}
                className="flex items-center gap-2"
                title={`${t.label}: ${t.requests} requests, ${t.serverErrors} server errors, ${t.clientErrors} client errors`}
              >
                <span className="w-[74px] shrink-0 text-[10px] muted">
                  {data.hours === 24 ? t.label.slice(11, 16) + " UTC" : t.label}
                </span>
                <div
                  className="h-3 bg-slate-100 rounded flex-1 overflow-hidden flex"
                  role="img"
                  aria-label={`${t.label}: ${t.requests} requests, ${t.serverErrors} server errors`}
                >
                  <div
                    className="bg-teal-600"
                    style={{ width: (100 * (t.requests - t.serverErrors)) / max + "%" }}
                  />
                  <div
                    className="bg-rose-500"
                    style={{ width: (100 * t.serverErrors) / max + "%" }}
                  />
                </div>
                <strong className="text-[11px] w-9 text-right">{fmt(t.requests)}</strong>
              </div>
            ))}
          </div>
        </section>
        <section className="card p-4 sm:p-5 min-w-0">
          <h2 className="heading text-lg">Health & schedulers</h2>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 mt-3 flex items-start gap-2">
            <Database size={19} className="text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-sm text-emerald-800">Database probe passed</p>
              <p className="text-xs muted">
                Tenant role + SELECT 1 · {data.dbMs} ms including pool and RLS checks.
              </p>
            </div>
          </div>
          {data.workers.map((w) => (
            <div key={w.name} className="rounded-xl border border-slate-200 p-3 mt-3">
              <div className="flex flex-wrap justify-between gap-2 items-center">
                <div className="flex items-center gap-2 min-w-0">
                  <Server size={16} className="text-teal-700 shrink-0" />
                  <strong className="text-sm break-words">{workers[w.name]}</strong>
                </div>
                <span
                  className={
                    "pill " +
                    (!w.configured || w.stale || w.status === "FAILED"
                      ? "bg-amber-50 text-amber-800"
                      : w.status === "COMPLETED"
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-slate-100 text-slate-700")
                  }
                >
                  {!w.configured
                    ? "Not configured"
                    : w.stale
                      ? "Stale"
                      : w.status === "NO_RUN"
                        ? "No run observed"
                        : w.status}
                </span>
              </div>
              <p className="text-xs muted mt-2">Last started: {time(w.startedAt)}</p>
              <p className="text-xs muted">Last successful run: {time(w.lastSuccessfulAt)}</p>
              {w.durationMs !== null && (
                <p className="text-xs muted">Previous duration: {fmt(w.durationMs)} ms</p>
              )}
            </div>
          ))}
          <p className="text-xs muted mt-3">
            Coarse platform scheduler heartbeat, not other tenants&apos; activity. Daily schedule; a
            completed run does not mean every provider delivery succeeded.
          </p>
        </section>
      </div>
      <section className="card p-4 sm:p-5 min-w-0">
        <h2 className="heading text-lg">Background job monitoring</h2>
        <p className="text-xs muted mt-1">
          Current workspace queues, regardless of API reporting range. Due = eligible now (including
          expired leases). Failures include retained FAILED records and uncertain email delivery.
        </p>
        <div className="grid md:grid-cols-3 gap-3 mt-4">
          {data.queues.map((q) => (
            <div key={q.queue} className="rounded-xl border border-slate-200 p-3 min-w-0">
              <h3 className="font-bold text-sm">{q.queue}</h3>
              <div className="grid grid-cols-2 gap-3 mt-3 text-sm">
                {[
                  ["Outstanding", q.outstanding],
                  ["Due now", q.due],
                  ["In flight", q.running],
                  ["Needs attention", q.failed],
                ].map(([label, value]) => (
                  <div key={label}>
                    <p className="text-xs muted">{label}</p>
                    <strong className="heading text-lg">{fmt(Number(value))}</strong>
                  </div>
                ))}
              </div>
              <p className="text-xs muted mt-3">
                Oldest due: {q.oldestDueMinutes === null ? "—" : fmt(q.oldestDueMinutes) + " min"}
              </p>
            </div>
          ))}
        </div>
      </section>
      <section className="card p-4 sm:p-5 min-w-0">
        <h2 className="heading text-lg">Endpoint performance & errors</h2>
        <p className="text-xs muted mt-1">
          Static route templates only. No request bodies, identifiers, query strings or exception
          messages are stored in metrics. P95 is the latency bucket containing the 95th percentile.
        </p>
        <div className="flex flex-wrap items-end gap-3 mt-3">
          <label className="label grow min-w-0">
            Search endpoint
            <input
              className="field"
              placeholder="/api/v1/leads"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label className="flex items-center gap-2 text-sm pb-2">
            <input
              type="checkbox"
              checked={errorsOnly}
              onChange={(e) => setErrorsOnly(e.target.checked)}
            />{" "}
            Server errors only
          </label>
        </div>
        {rows.length === 0 ? (
          <p className="muted text-sm mt-4">
            No matching telemetry yet. Metrics are recorded after authenticated API responses.
          </p>
        ) : (
          <ScrollRegion label="Endpoint metrics" className="mt-3">
            <table className="table min-w-[780px]">
              <thead>
                <tr>
                  <th>Endpoint</th>
                  <th>Requests</th>
                  <th>Avg</th>
                  <th>P95</th>
                  <th>4xx</th>
                  <th>5xx</th>
                  <th>Last 5xx</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.method + r.route}>
                    <td>
                      <span className="text-[11px] font-bold text-teal-700 mr-2">{r.method}</span>
                      <code className="text-xs">{r.route}</code>
                    </td>
                    <td>{fmt(r.requests)}</td>
                    <td>{r.averageMs === null ? "—" : r.averageMs + " ms"}</td>
                    <td>{r.p95 ?? "—"}</td>
                    <td>{r.clientErrors}</td>
                    <td className={r.serverErrors ? "text-rose-700 font-bold" : ""}>
                      {r.serverErrors}
                    </td>
                    <td className="text-xs muted">{time(r.lastServerErrorAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        )}
      </section>
    </div>
  );
}
