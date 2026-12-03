"use client";
import { GlassSelect } from "@/components/glass-select";
import { useState } from "react";
import Link from "next/link";
import { formatMoney } from "@/components/ui";
type Result = {
  leads: { id: string; title: string; stage: string; valueMinor: number | null }[];
  groups: { stage: string; _count: { _all: number }; _sum: { valueMinor: number | null } }[];
  total: number;
  ai: string | null;
};
export default function IntelligencePanel({
  currency,
  aiEnabled,
}: {
  currency: string;
  aiEnabled: boolean;
}) {
  const [mode, setMode] = useState("overdue"),
    [threshold, setThreshold] = useState("50000"),
    [question, setQuestion] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<Result | null>(null);
  async function analyze(useAI: boolean) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/v1/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          thresholdMinor: Math.round(Number(threshold) * 100),
          question,
          useAI,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw Error(j.error?.message || "Analysis failed");
      setResult(j.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <section className="card p-5">
        <h2 className="heading text-lg">Lead insights</h2>
        <p className="muted text-xs mt-2">
          Search live CRM data using safe filters. Optional AI summarizes aggregate data only.
        </p>
        <div className="grid sm:grid-cols-2 gap-3 mt-4">
          <label className="text-sm font-bold">
            Analysis
            <GlassSelect
              className="field"
              value={mode}
              onValueChange={(nextValue) => setMode(nextValue)}
            >
              <option value="overdue">Overdue follow-ups</option>
              <option value="highValue">High-value leads</option>
              <option value="inactive">Inactive for 7 days</option>
              <option value="summary">Pipeline summary</option>
            </GlassSelect>
          </label>
          {mode === "highValue" && (
            <label className="text-sm font-bold">
              Minimum value
              <input
                type="number"
                min="0"
                className="field"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
              />
            </label>
          )}
        </div>
        <label className="label mt-4">AI question (optional)</label>
        <input
          className="field"
          value={question}
          maxLength={500}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="What should we prioritize this week?"
        />
        <div className="flex flex-wrap gap-2 mt-4">
          <button className="btn btn-primary" disabled={busy} onClick={() => void analyze(false)}>
            Analyze CRM records
          </button>
          <button
            className="btn btn-secondary"
            disabled={busy || !aiEnabled}
            onClick={() => void analyze(true)}
          >
            Generate AI insight
          </button>
        </div>
        {!aiEnabled && (
          <p className="text-xs muted mt-2">
            AI provider not configured for this workspace; rules-based analysis remains available.
          </p>
        )}
        {error && (
          <p role="alert" className="text-rose-700 mt-3">
            {error}
          </p>
        )}
      </section>
      {result && (
        <>
          <section className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {result.groups.map((g) => (
              <div className="card p-4" key={g.stage}>
                <p className="muted text-xs">{g.stage}</p>
                <p className="heading text-2xl">{g._count._all}</p>
                <p className="text-xs">{formatMoney(g._sum.valueMinor ?? 0, currency)}</p>
              </div>
            ))}
          </section>
          {result.ai && (
            <section className="card p-5">
              <h2 className="heading text-lg">AI recommendation</h2>
              <p className="text-sm whitespace-pre-wrap mt-3">{result.ai}</p>
            </section>
          )}
          <section className="card p-5">
            <h2 className="heading text-lg">{result.total} matching leads</h2>
            {result.leads.map((l) => (
              <div key={l.id} className="flex justify-between gap-3 py-3 border-b">
                <Link className="font-bold text-teal-700 text-sm" href={`/leads/${l.id}`}>
                  {l.title}
                </Link>
                <span className="text-xs muted">
                  {l.stage} · {formatMoney(l.valueMinor ?? 0, currency)}
                </span>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
