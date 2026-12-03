"use client";
import { GlassSelect } from "@/components/glass-select";
import { useState } from "react";
import { Download, SlidersHorizontal, BarChart3 } from "lucide-react";
import { stageName, sourceName, stages } from "@/components/ui";
import type { BuiltReport, ReportFilters } from "@/lib/report-builder";

import CustomReportResult, { groupOptions } from "./custom-report-result";

type Option = { id: string; name: string };
async function runRequest(filters: ReportFilters, format: "json" | "csv") {
  const response = await fetch("/api/v1/reports/custom", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filters, format }),
  });
  if (!response.ok) {
    const j = await response.json();
    throw Error(j.error?.message || "Report request failed");
  }
  return response;
}
export default function CustomReportBuilder({
  initial,
  pipelines,
  members,
  currencies,
  timezone,
  readAll,
  canExport,
}: {
  initial: ReportFilters;
  pipelines: Option[];
  members: Option[];
  currencies: string[];
  timezone: string;
  readAll: boolean;
  canExport: boolean;
}) {
  const [filters, setFilters] = useState(initial);
  const [result, setResult] = useState<BuiltReport | null>(null);
  const [busy, setBusy] = useState<"report" | "export" | null>(null);
  const [error, setError] = useState("");
  function change<K extends keyof ReportFilters>(key: K, value: ReportFilters[K]) {
    setFilters((f) => ({ ...f, [key]: value }));
  }
  async function analyze() {
    setBusy("report");
    setError("");
    setResult(null);
    try {
      const response = await runRequest(filters, "json");
      setResult((await response.json()).data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Report request failed");
    } finally {
      setBusy(null);
    }
  }
  async function download() {
    if (!result) return;
    setBusy("export");
    setError("");
    try {
      const response = await runRequest(result.filters, "csv"),
        blob = await response.blob(),
        url = URL.createObjectURL(blob);
      try {
        const a = document.createElement("a");
        a.href = url;
        a.download = "leadloop-custom-report.csv";
        a.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(null);
    }
  }
  const dirty =
    result &&
    Object.keys({ ...filters, ...result.filters }).some(
      (k) => filters[k as keyof ReportFilters] !== result.filters[k as keyof ReportFilters],
    );
  return (
    <section className="card p-4 sm:p-6 min-w-0 space-y-5 mb-5">
      <div className="flex flex-wrap justify-between gap-3 items-start">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
            Analytics studio
          </p>
          <h2 className="heading text-xl mt-1">Custom report builder</h2>
          <p className="muted text-sm mt-1">
            Explore a filtered lead cohort, compare segments and export aggregate results.
          </p>
        </div>
        <div className="p-3 bg-teal-50 text-teal-700 rounded-xl">
          <SlidersHorizontal size={22} />
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void analyze();
        }}
        className="space-y-4"
      >
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <label className="label min-w-0">
            From date
            <input
              type="date"
              required
              className="field w-full min-w-0"
              value={filters.from}
              onChange={(e) => change("from", e.target.value)}
            />
          </label>
          <label className="label min-w-0">
            To date
            <input
              type="date"
              required
              min={filters.from}
              className="field w-full min-w-0"
              value={filters.to}
              onChange={(e) => change("to", e.target.value)}
            />
          </label>
          <label className="label">
            Date basis
            <GlassSelect
              aria-label="Date basis"
              className="field"
              value={filters.dateBasis}
              onValueChange={(nextValue) =>
                change("dateBasis", nextValue as ReportFilters["dateBasis"])
              }
            >
              <option value="created">Lead creation date</option>
              <option value="closed">Lead closure date</option>
            </GlassSelect>
          </label>
          <label className="label">
            Group by
            <GlassSelect
              aria-label="Group by"
              className="field"
              value={filters.groupBy}
              onValueChange={(nextValue) =>
                change("groupBy", nextValue as ReportFilters["groupBy"])
              }
            >
              {Object.entries(groupOptions).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </GlassSelect>
          </label>
          <label className="label">
            Lead source
            <GlassSelect
              aria-label="Lead source"
              className="field"
              value={filters.source ?? ""}
              onValueChange={(nextValue) =>
                change("source", (nextValue || undefined) as ReportFilters["source"])
              }
            >
              <option value="">All sources</option>
              {Object.entries(sourceName).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </GlassSelect>
          </label>
          <label className="label">
            Current stage
            <GlassSelect
              aria-label="Current stage"
              className="field"
              value={filters.stage ?? ""}
              onValueChange={(nextValue) =>
                change("stage", (nextValue || undefined) as ReportFilters["stage"])
              }
            >
              <option value="">All stages</option>
              {stages.map((s) => (
                <option key={s} value={s}>
                  {stageName[s]}
                </option>
              ))}
            </GlassSelect>
          </label>
          <label className="label">
            Pipeline
            <GlassSelect
              aria-label="Pipeline"
              className="field"
              value={filters.pipelineId === undefined ? "all" : filters.pipelineId || "standard"}
              onValueChange={(nextValue) =>
                change(
                  "pipelineId",
                  nextValue === "all" ? undefined : nextValue === "standard" ? "" : nextValue,
                )
              }
            >
              <option value="all">All pipelines</option>
              <option value="standard">Standard sales</option>
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </GlassSelect>
          </label>
          {readAll && (
            <label className="label">
              Assigned to
              <GlassSelect
                aria-label="Assigned to"
                className="field"
                value={filters.assignee === undefined ? "all" : filters.assignee || "unassigned"}
                onValueChange={(nextValue) =>
                  change(
                    "assignee",
                    nextValue === "all" ? undefined : nextValue === "unassigned" ? "" : nextValue,
                  )
                }
              >
                <option value="all">All assignees</option>
                <option value="unassigned">Unassigned</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </GlassSelect>
            </label>
          )}
          <label className="label">
            Currency
            <GlassSelect
              aria-label="Currency"
              className="field"
              value={filters.currency ?? ""}
              onValueChange={(nextValue) => change("currency", nextValue || undefined)}
            >
              <option value="">All currencies (separate)</option>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </GlassSelect>
          </label>
        </div>
        <p className="muted text-xs">
          Dates are inclusive in {timezone}. Maximum 366 calendar days.{" "}
          {filters.dateBasis === "created"
            ? "Results show current outcomes of leads created in the period."
            : "Only currently closed leads with a closure date in the period."}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" disabled={!!busy}>
            <BarChart3 size={16} />
            {busy === "report" ? "Generating…" : "Run report"}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!!busy}
            onClick={() => {
              setFilters(initial);
              setResult(null);
              setError("");
            }}
          >
            Reset filters
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!result || !canExport || !!busy || !!dirty}
            onClick={() => void download()}
          >
            <Download size={16} />
            {busy === "export" ? "Downloading…" : "Download CSV"}
          </button>
        </div>
        {!canExport && (
          <p className="muted text-xs">
            CSV export requires export permission and a regular account.
          </p>
        )}
        {dirty && (
          <p className="muted text-xs">
            Filters changed. Run report again to update these results and enable export.
          </p>
        )}
      </form>
      {busy && (
        <p role="status" className="text-sm muted">
          {busy === "report" ? "Calculating report…" : "Preparing CSV…"}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-rose-700 break-words">
          {error}
        </p>
      )}
      {result && <CustomReportResult result={result} />}
    </section>
  );
}
