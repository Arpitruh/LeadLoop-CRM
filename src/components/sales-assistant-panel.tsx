"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatMoney, formatDate } from "@/components/ui";
import type { assessLead, forecastPipeline, summarizeConversation } from "@/lib/sales-assistant";

type Assessment = ReturnType<typeof assessLead>;
type Overview = {
  forecast: ReturnType<typeof forecastPipeline>;
  leads: ({
    id: string;
    title: string;
    stage: string;
    valueMinor: number | null;
    currencyCode: string;
  } & Assessment)[];
  openCount: number;
  sampleSize: number;
};
type Detail = {
  id: string;
  title: string;
  stage: string;
  assessment: Assessment;
  conversation: Omit<ReturnType<typeof summarizeConversation>, "latest"> & {
    latest: {
      channel: string;
      direction: string;
      status: string;
      createdAt: string;
      excerpt: string;
    }[];
  };
  draft: string | null;
  ai: string | null;
  generated: "summary" | "draft" | null;
};
async function request<T>(body: object): Promise<T> {
  const response = await fetch("/api/v1/intelligence/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok) throw Error(json.error?.message || "Assistant request failed");
  return json.data;
}
export default function SalesAssistantPanel({ aiEnabled }: { aiEnabled: boolean }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const [draftSource, setDraftSource] = useState<"rules" | "ai">("rules");
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const detailId = detail?.id;
  useEffect(() => {
    if (detailId) detailHeading.current?.focus();
  }, [detailId]);
  async function refresh() {
    setBusy(true);
    setError("");
    setDetail(null);
    setDraft("");
    setCopied(false);
    try {
      setOverview(await request<Overview>({ action: "overview" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Assistant request failed");
    } finally {
      setBusy(false);
    }
  }
  async function inspect(leadId: string, generate?: "summary" | "draft") {
    setBusy(true);
    setError("");
    setCopied(false);
    if (!generate) {
      setDetail(null);
      setDraft("");
    }
    try {
      const result = await request<Detail>({ action: "lead", leadId, generate });
      setDetail(result);
      if (!result.draft) {
        setDraft("");
        setDraftSource("rules");
      } else if (result.generated === "draft") {
        setDraft(result.ai ?? result.draft);
        setDraftSource(result.ai ? "ai" : "rules");
      } else if (!generate) {
        setDraft(result.draft);
        setDraftSource("rules");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Assistant request failed");
    } finally {
      setBusy(false);
    }
  }
  const matches =
    overview?.leads.filter((l) => l.title.toLowerCase().includes(search.trim().toLowerCase())) ??
    [];
  return (
    <section className="card p-4 sm:p-5 space-y-4 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold text-teal-700 uppercase tracking-wide">Sales copilot</p>
          <h2 className="heading text-xl mt-1">Advanced sales assistant</h2>
          <p className="muted text-sm mt-1">
            Rank opportunities, review recent conversations and prepare your next follow-up.
          </p>
        </div>
        <button className="btn btn-primary" disabled={busy} onClick={() => void refresh()}>
          {overview ? "Refresh scores" : "Analyze sales pipeline"}
        </button>
      </div>
      <p className="text-xs muted">
        Scores and forecasts use transparent rules, not trained win probabilities. AI generation is
        optional and receives only metadata, not customer names, contact details or message text.
      </p>
      {busy && (
        <p role="status" className="text-sm muted">
          Analyzing CRM records…
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-rose-700 break-words">
          {error}
        </p>
      )}
      {overview && (
        <>
          <div className="space-y-2">
            <h3 className="heading text-lg">Sales forecast</h3>
            <p className="text-xs muted">
              All visible leads, separated by currency. Open value weighted by stage: New 20%,
              Contacted 40%, Quote sent 65%. No close-date prediction; won value is separate.
              Missing deal values are excluded.
            </p>
            {overview.forecast.length === 0 && (
              <p className="text-sm muted">No visible pipeline records yet.</p>
            )}
            {overview.forecast.map((f) => (
              <div key={f.currencyCode} className="rounded-xl border border-slate-200 p-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <p className="text-xs muted">Open pipeline · {f.currencyCode}</p>
                    <p className="heading text-lg break-all">
                      {formatMoney(f.openMinor, f.currencyCode)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs muted">Weighted pipeline estimate</p>
                    <p className="heading text-lg break-all">
                      {formatMoney(f.weightedMinor, f.currencyCode)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs muted">Won lead value</p>
                    <p className="heading text-lg break-all">
                      {formatMoney(f.wonMinor, f.currencyCode)}
                    </p>
                  </div>
                </div>
                <p className="text-xs muted mt-2">
                  {f.openCount} open · {f.unvaluedCount} with no recorded value
                </p>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <h3 className="heading text-lg">Lead scores & next best actions</h3>
            <p className="text-xs muted">
              Scored {overview.sampleSize} of {overview.openCount} open leads
              {overview.openCount > overview.sampleSize
                ? " (most recently updated first; ranking applies to this sample only)"
                : ""}
              . Closed leads are excluded.
            </p>
            <label className="label" htmlFor="assistant-search">
              Search scored leads
            </label>
            <input
              id="assistant-search"
              className="field"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title"
            />
            {matches.length === 0 && <p className="text-sm muted">No matching open leads.</p>}
            <ul className="grid xl:grid-cols-2 gap-2 max-h-[34rem] overflow-y-auto">
              {matches.map((l) => (
                <li key={l.id} className="rounded-xl border border-slate-200 p-3 min-w-0">
                  <div className="flex items-start gap-3">
                    <div className="shrink-0 bg-teal-50 text-teal-800 rounded-lg p-2 text-center w-16">
                      <strong className="text-xl">{l.score}</strong>
                      <p className="text-[10px]">/ 100</p>
                    </div>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={"/leads/" + l.id}
                        className="font-bold text-teal-700 text-sm break-words"
                      >
                        {l.title}
                      </Link>
                      <p className="text-xs muted break-words">
                        {l.stage} · {formatMoney(l.valueMinor, l.currencyCode)}
                      </p>
                      <p className="text-sm mt-2 break-words">{l.action}</p>
                      {l.hasOverdueTask && (
                        <p className="text-xs text-amber-800 mt-1">Overdue follow-up</p>
                      )}
                    </div>
                  </div>
                  <button
                    className="btn btn-secondary mt-3 w-full sm:w-auto"
                    disabled={busy}
                    onClick={() => void inspect(l.id)}
                    aria-label={"Review assistant for " + l.title}
                  >
                    Review lead
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
      {detail && (
        <div className="space-y-4 border-t border-slate-200 pt-4 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 ref={detailHeading} tabIndex={-1} className="heading text-lg break-words">
                Lead assistant: {detail.title}
              </h3>
              <p className="text-sm muted">{detail.assessment.action}</p>
            </div>
            <button
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => {
                setDetail(null);
                setDraft("");
              }}
            >
              Close
            </button>
          </div>
          <div>
            <h4 className="font-bold text-sm">
              Score breakdown · {detail.assessment.score ?? "Closed"}
            </h4>
            <ul className="grid sm:grid-cols-2 gap-1 mt-2">
              {detail.assessment.factors.map((f) => (
                <li
                  key={f.label}
                  className="flex justify-between gap-2 text-xs rounded-lg bg-slate-50 p-2"
                >
                  <span>{f.label}</span>
                  <strong>
                    {f.points > 0 ? "+" : ""}
                    {f.points}
                  </strong>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-sm">Recent conversation summary</h4>
            <p className="text-xs muted mt-1">
              Latest {detail.conversation.count} recorded interactions (up to 8):{" "}
              {detail.conversation.inbound} inbound · {detail.conversation.outbound} outbound.
              Drafts and pending sends excluded.
            </p>
            {detail.conversation.latest.map((m, i) => (
              <div key={i} className="mt-2 border-l-2 border-teal-200 pl-3">
                <p className="text-xs font-bold">
                  {m.channel} · {m.direction} · {formatDate(m.createdAt)} (logged)
                </p>
                <p className="text-sm whitespace-pre-wrap break-words">{m.excerpt}</p>
              </div>
            ))}
            {aiEnabled && (
              <button
                className="btn btn-secondary mt-3"
                disabled={busy}
                onClick={() => void inspect(detail.id, "summary")}
              >
                Generate AI conversation overview
              </button>
            )}
            {detail.generated === "summary" && detail.ai && (
              <p className="rounded-xl bg-teal-50 p-3 text-sm whitespace-pre-wrap break-words mt-3">
                {detail.ai}
              </p>
            )}
          </div>
          <div>
            <h4 className="font-bold text-sm">Follow-up message draft</h4>
            {detail.draft === null ? (
              <p className="text-sm muted mt-2">
                Outreach drafts are unavailable until the lead is open and contact consent is
                recorded.
              </p>
            ) : (
              <>
                <p className="text-xs muted mt-1">
                  Review and edit before copying. Nothing is sent or saved automatically.
                </p>
                <label className="sr-only" htmlFor="assistant-draft">
                  Message draft
                </label>
                <textarea
                  id="assistant-draft"
                  className="field mt-2 min-h-32"
                  value={draft}
                  maxLength={4000}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    setCopied(false);
                  }}
                />
                <div className="flex flex-wrap gap-2 mt-2">
                  {aiEnabled && (
                    <button
                      className="btn btn-secondary"
                      disabled={busy}
                      onClick={() => void inspect(detail.id, "draft")}
                    >
                      Generate AI message
                    </button>
                  )}
                  <button
                    className="btn btn-secondary"
                    disabled={busy || !draft.trim()}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(draft);
                        setCopied(true);
                        setError("");
                      } catch {
                        setError(
                          "Could not copy automatically; select and copy the draft manually.",
                        );
                      }
                    }}
                  >
                    {copied ? "Copied" : "Copy draft"}
                  </button>
                </div>
                <p role="status" className="text-xs muted mt-2">
                  {draftSource === "ai"
                    ? "AI-generated draft — verify accuracy."
                    : "Rules-based draft."}
                </p>
              </>
            )}
            {!aiEnabled && (
              <p className="text-xs muted mt-2">
                External AI is disabled in demo mode or not configured. Local suggestions and drafts
                still work.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
