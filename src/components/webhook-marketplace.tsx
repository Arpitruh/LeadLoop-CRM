"use client";
import { GlassSelect } from "@/components/glass-select";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Cable, Plug, Workflow, RefreshCw, ShieldCheck } from "lucide-react";

const events = ["lead.created", "lead.stage_changed", "lead.archived"] as const;
const descriptions = {
  "lead.created": "New lead created",
  "lead.stage_changed": "Stage or pipeline changed",
  "lead.archived": "Lead archived",
};
type Endpoint = {
  id: string;
  name: string;
  host: string;
  events: string[];
  enabled: boolean;
  verifiedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};
type Delivery = {
  id: string;
  endpointId: string;
  event: string;
  status: string;
  attempts: number;
  lastHttpStatus: number | null;
  lastError: string | null;
  createdAt: string;
  nextAttemptAt: string;
  completedAt: string | null;
};
type Provider = "custom" | "zapier" | "make";
const providers = [
  {
    id: "custom",
    title: "Custom webhook",
    description: "Connect a public HTTPS endpoint to LeadLoop's signed JSON events.",
    icon: Plug,
  },
  {
    id: "zapier",
    title: "Zapier",
    description: "Receive events using the Webhooks by Zapier Catch Hook trigger.",
    icon: Workflow,
  },
  {
    id: "make",
    title: "Make",
    description: "Receive events using a Custom webhook in a Make scenario.",
    icon: Cable,
  },
] as const;
const statusColor: Record<string, string> = {
  DELIVERED: "bg-emerald-50 text-emerald-800",
  FAILED: "bg-rose-50 text-rose-800",
  PENDING: "bg-amber-50 text-amber-800",
  SENDING: "bg-sky-50 text-sky-800",
  CANCELLED: "bg-slate-100 text-slate-600",
};
export default function WebhookMarketplace({
  demo,
  configured,
  scheduled,
  endpoints,
  deliveries,
}: {
  demo: boolean;
  configured: boolean;
  scheduled: boolean;
  endpoints: Endpoint[];
  deliveries: Delivery[];
}) {
  const router = useRouter();
  const [provider, setProvider] = useState<Provider>("custom");
  const [name, setName] = useState(""),
    [url, setUrl] = useState(""),
    [selected, setSelected] = useState<string[]>(["lead.created"]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [feedback, setFeedback] = useState(""),
    [secret, setSecret] = useState(""),
    [filter, setFilter] = useState("all"),
    [status, setStatus] = useState("all");
  async function execute(data: object) {
    setBusy(true);
    setError("");
    setFeedback("");
    setSecret("");
    try {
      const res = await fetch("/api/v1/integrations/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok) throw Error(json.error?.message || "Unable to manage webhook");
      if (json.data.secret) {
        setSecret(json.data.secret);
        setName("");
        setUrl("");
        setFeedback("Endpoint created. Save the signing secret, then send a connection test.");
      } else if ("delivered" in json.data)
        setFeedback(
          `Delivered ${json.data.delivered} · pending retry ${json.data.pending} · failed ${json.data.failed} · cancelled ${json.data.cancelled}`,
        );
      else setFeedback("Endpoint updated.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to manage webhook");
    } finally {
      setBusy(false);
    }
  }
  const disabled = busy || demo || !configured;
  const logs = deliveries.filter(
    (d) =>
      (filter === "all" || filter === d.endpointId) && (status === "all" || status === d.status),
  );
  return (
    <div className="space-y-5 min-w-0">
      <section className="card p-4 sm:p-6 space-y-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-teal-700">
            Integration catalog
          </p>
          <h2 className="heading text-xl mt-1">Connect your applications</h2>
          <p className="muted text-sm mt-1">
            Select a receiver to get setup guidance. Zapier and Make use generic webhooks, not
            native marketplace apps.
          </p>
        </div>
        <div className="grid md:grid-cols-3 gap-3">
          {providers.map((p) => {
            const Icon = p.icon;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={provider === p.id}
                onClick={() => {
                  setProvider(p.id);
                  if (p.id !== "custom" && !name) setName(p.title);
                }}
                className={`text-left border rounded-xl p-4 min-w-0 ${provider === p.id ? "border-teal-500 bg-teal-50" : "border-slate-200 hover:border-teal-400"}`}
              >
                <Icon size={24} className="text-teal-700" />
                <strong className="block mt-2">{p.title}</strong>
                <span className="block text-xs muted mt-1">{p.description}</span>
              </button>
            );
          })}
        </div>
        <div className="rounded-xl border border-slate-200 p-3 text-sm">
          <strong>Setup: {providers.find((p) => p.id === provider)?.title}</strong>
          <ol className="list-decimal pl-5 space-y-1 mt-2 text-xs muted">
            <li>
              {provider === "zapier"
                ? "Create a Catch Hook trigger in Webhooks by Zapier and copy its unique HTTPS URL."
                : provider === "make"
                  ? "Add a Custom webhook module to your Make scenario and copy its HTTPS URL."
                  : "Prepare a receiver that accepts signed JSON POST requests."}
            </li>
            <li>Create an endpoint below. Store the one-time signing secret securely.</li>
            <li>
              Send a synthetic test and confirm receipt at the destination before enabling live
              events.
            </li>
            <li>
              Choose events and process pending deliveries or wait for the scheduled worker.
              Deduplicate by delivery ID.
            </li>
          </ol>
        </div>
      </section>
      <section className="card p-4 sm:p-6 space-y-4 min-w-0">
        <h2 className="heading text-lg">Webhook management</h2>
        <p className="text-xs muted">
          Public HTTPS only. URLs and signing secrets are encrypted. Events contain IDs and stage
          metadata, not names, email addresses, phone numbers or message content. The receiver must
          verify signatures when supported.
        </p>
        {demo ? (
          <p className="rounded-xl bg-amber-50 text-amber-900 p-3 text-sm">
            Demo: fictional endpoint and delivery log. No external requests or changes are allowed.
          </p>
        ) : !configured ? (
          <p className="rounded-xl bg-amber-50 text-amber-900 p-3 text-sm">
            Webhook encryption is not configured. Existing endpoints can still be paused or removed.
          </p>
        ) : !scheduled ? (
          <p className="rounded-xl bg-amber-50 text-amber-900 p-3 text-sm">
            Scheduled worker is not configured; process deliveries manually.
          </p>
        ) : (
          <p className="text-xs muted">
            Automatic delivery is scheduled daily at 02:00 UTC. Use Process pending deliveries for
            immediate processing.
          </p>
        )}
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void execute({ action: "create", name, url, events: selected });
          }}
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="label">
              Endpoint name
              <input
                className="field"
                value={name}
                required
                minLength={2}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                placeholder="Sales automation"
              />
            </label>
            <label className="label min-w-0">
              HTTPS destination
              <input
                className="field"
                type="url"
                required
                maxLength={2000}
                autoComplete="off"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://hooks.example.com/…"
              />
            </label>
          </div>
          <fieldset>
            <legend className="label">Events to subscribe</legend>
            <div className="flex flex-wrap gap-3">
              {events.map((e) => (
                <label key={e} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selected.includes(e)}
                    onChange={(v) =>
                      setSelected((s) => (v.target.checked ? [...s, e] : s.filter((x) => x !== e)))
                    }
                  />
                  {descriptions[e]}
                </label>
              ))}
            </div>
          </fieldset>
          <button className="btn btn-primary" disabled={disabled || !selected.length}>
            Create webhook endpoint
          </button>
        </form>
        {secret && (
          <div className="rounded-xl p-3 bg-amber-50 text-amber-900 min-w-0">
            <p className="font-bold text-sm">Signing secret · shown once</p>
            <code className="break-all text-xs">{secret}</code>
            <div className="flex gap-2 mt-2">
              <button
                className="btn btn-secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(secret);
                    setFeedback("Signing secret copied.");
                  } catch {
                    setError("Could not copy; select the signing secret manually.");
                  }
                }}
              >
                Copy secret
              </button>
              <button className="btn btn-secondary" onClick={() => setSecret("")}>
                Hide
              </button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-rose-700 break-words">
            {error}
          </p>
        )}
        {feedback && (
          <p role="status" className="text-sm text-teal-800">
            {feedback}
          </p>
        )}
        {busy && (
          <p role="status" className="muted text-sm">
            Working…
          </p>
        )}
        <div className="border-t border-slate-200 pt-4">
          <div className="flex flex-wrap gap-2 justify-between items-center">
            <h3 className="heading text-base">Configured endpoints</h3>
            <button
              className="btn btn-secondary"
              disabled={disabled}
              onClick={() => void execute({ action: "process" })}
            >
              <RefreshCw size={14} /> Process pending deliveries
            </button>
          </div>
          {!endpoints.length && (
            <p className="muted text-sm mt-3">No endpoints yet. Create one to get started.</p>
          )}
          {endpoints.map((e) => (
            <div key={e.id} className="rounded-xl border border-slate-200 p-3 mt-3 min-w-0">
              <div className="flex flex-wrap justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold break-words">{e.name}</p>
                  <p className="muted text-xs break-all">{e.host} · Path hidden</p>
                </div>
                <span className="pill bg-slate-100 shrink-0 self-start">
                  {e.revokedAt
                    ? "Removed"
                    : e.enabled
                      ? "Active"
                      : e.verifiedAt
                        ? "Paused"
                        : "Awaiting test"}
                </span>
              </div>
              <p className="text-xs muted mt-2 break-all">{e.events.join(" · ")}</p>
              {e.verifiedAt && (
                <p className="text-xs text-teal-700 mt-2 flex gap-1 items-center">
                  <ShieldCheck size={15} /> Receiver test accepted
                </p>
              )}
              {!e.revokedAt && (
                <div className="flex flex-wrap gap-2 mt-3">
                  <button
                    className="btn btn-secondary"
                    disabled={disabled}
                    onClick={() => void execute({ action: "test", id: e.id })}
                  >
                    Send test
                  </button>
                  {e.enabled ? (
                    <button
                      className="btn btn-secondary"
                      disabled={busy || demo}
                      onClick={() => void execute({ action: "pause", id: e.id })}
                    >
                      Pause
                    </button>
                  ) : (
                    <button
                      className="btn btn-primary"
                      disabled={disabled || !e.verifiedAt}
                      onClick={() => void execute({ action: "enable", id: e.id })}
                    >
                      Enable
                    </button>
                  )}
                  <button
                    className="btn btn-secondary text-rose-700"
                    disabled={busy || demo}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Remove this endpoint permanently? Its encrypted credentials and queued deliveries will be cleared.",
                        )
                      )
                        void execute({ action: "remove", id: e.id });
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
      <section className="card p-4 sm:p-6 min-w-0 space-y-3">
        <h2 className="heading text-lg">Integration activity log</h2>
        <p className="muted text-xs">
          Latest 100 deliveries. HTTP 2xx confirms receiver acceptance, not completion of downstream
          workflows. Retries may produce duplicates; delivery IDs remain stable. Old entries are
          retained for 30 days after completion.
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="label">
            Filter endpoint
            <GlassSelect
              aria-label="Filter endpoint"
              className="field"
              value={filter}
              onValueChange={(nextValue) => setFilter(nextValue)}
            >
              <option value="all">All endpoints</option>
              {endpoints.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </GlassSelect>
          </label>
          <label className="label">
            Delivery status
            <GlassSelect
              aria-label="Delivery status"
              className="field"
              value={status}
              onValueChange={(nextValue) => setStatus(nextValue)}
            >
              <option value="all">All statuses</option>
              {Object.keys(statusColor).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </GlassSelect>
          </label>
        </div>
        {!logs.length && <p className="muted text-sm">No matching deliveries.</p>}
        {logs.map((d) => (
          <div key={d.id} className="rounded-xl border border-slate-200 p-3 min-w-0">
            <div className="flex flex-wrap justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-sm break-all">{d.event}</p>
                <p className="text-xs muted break-words">
                  {endpoints.find((e) => e.id === d.endpointId)?.name ?? "Removed endpoint"} ·{" "}
                  {new Date(d.createdAt).toLocaleString()}
                </p>
              </div>
              <span className={"pill self-start " + (statusColor[d.status] ?? "bg-slate-100")}>
                {d.status}
              </span>
            </div>
            <p className="text-xs muted mt-2">
              Attempts: {d.attempts} · HTTP {d.lastHttpStatus ?? "—"}
            </p>
            <p className="text-[11px] muted break-all">Delivery ID: {d.id}</p>
            {d.lastError && <p className="text-xs text-rose-700 mt-1">{d.lastError}</p>}
            {d.status === "PENDING" && (
              <p className="text-xs muted mt-1">
                Eligible after {new Date(d.nextAttemptAt).toLocaleString()}
              </p>
            )}
            {d.status === "FAILED" && (
              <button
                className="btn btn-secondary mt-2"
                disabled={disabled || !!endpoints.find((e) => e.id === d.endpointId)?.revokedAt}
                onClick={() => void execute({ action: "retry", id: d.id })}
              >
                Retry delivery
              </button>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
