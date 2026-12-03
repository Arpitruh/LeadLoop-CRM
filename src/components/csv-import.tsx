"use client";
import { GlassSelect } from "@/components/glass-select";
import { useState } from "react";
import { parseCsv } from "@/lib/csv";
import type { FieldView, PipelineView } from "@/lib/custom-crm";
import { useRouter } from "next/navigation";
export default function CsvImport({
  pipelines,
  fields,
  contacts,
}: {
  pipelines: PipelineView[];
  fields: FieldView[];
  contacts: FieldView[];
}) {
  const [csv, setCsv] = useState(""),
    [headers, setHeaders] = useState<string[]>([]),
    [mapping, setMapping] = useState<Record<string, number>>({}),
    [pipelineId, setPipelineId] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [rows, setRows] = useState<{ row: number; status: string; title?: string; error?: string }[]>(
      [],
    ),
    [previewed, setPreviewed] = useState(false);
  const router = useRouter();
  const columns = [
    ...["name", "phone", "email", "title", "interest", "source", "valueMinor"].map((x) => ({
      id: x,
      label: x,
    })),
    ...fields.map((f) => ({ id: "lead:" + f.id, label: "Lead: " + f.label })),
    ...contacts.map((f) => ({ id: "contact:" + f.id, label: "Contact: " + f.label })),
  ];
  async function load(file: File) {
    setError("");
    setRows([]);
    setPreviewed(false);
    try {
      if (file.size > 28000) throw Error("CSV must be under 28 KB");
      const text = await file.text();
      const [head] = parseCsv(text);
      setCsv(text);
      setHeaders(head);
      setMapping(
        Object.fromEntries(
          columns.flatMap((c) => {
            const i = head.findIndex((h) => h.trim().toLowerCase() === c.label.toLowerCase());
            return i >= 0 ? [[c.id, i]] : [];
          }),
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid file");
      setCsv("");
    }
  }
  async function run(preview: boolean) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/v1/leads/csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv, mapping, pipelineId, preview }),
      });
      const j = await r.json();
      if (!r.ok) throw Error(j.error?.message || "Import failed");
      setRows(j.data.results);
      setPreviewed(preview);
      if (!preview) router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="card p-4 mb-5">
      <summary className="font-bold text-sm cursor-pointer">Import / export CSV</summary>
      <div className="mt-4 space-y-4">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            window.location.assign(new URL("/api/v1/leads/csv", window.location.origin).href)
          }
        >
          Download leads CSV
        </button>
        <p className="muted text-xs">
          Upload up to 100 rows, map columns and preview. Values use minor currency units; every row
          needs name, title and phone or email.
        </p>
        <input
          aria-label="CSV file"
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void load(file);
          }}
        />
        {csv && (
          <>
            <label className="label" htmlFor="csv-pipeline">
              Target pipeline
            </label>
            <GlassSelect
              id="csv-pipeline"
              className="field"
              value={pipelineId}
              onValueChange={(nextValue) => {
                setPipelineId(nextValue);
                setPreviewed(false);
              }}
            >
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </GlassSelect>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {columns.map((c) => (
                <label key={c.id} className="text-xs font-bold">
                  {c.label}
                  <GlassSelect
                    className="field"
                    value={mapping[c.id] ?? ""}
                    onValueChange={(nextValue) => {
                      const next = { ...mapping };
                      if (nextValue === "") delete next[c.id];
                      else next[c.id] = Number(nextValue);
                      setMapping(next);
                      setPreviewed(false);
                    }}
                  >
                    <option value="">Skip</option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </GlassSelect>
                </label>
              ))}
            </div>
            <div className="flex gap-2 flex-wrap">
              <button className="btn btn-secondary" disabled={busy} onClick={() => void run(true)}>
                Preview import
              </button>
              <button
                className="btn btn-primary"
                disabled={busy || !previewed || !rows.some((r) => r.status === "valid")}
                onClick={() => void run(false)}
              >
                Import valid rows
              </button>
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="text-rose-700 text-sm">
            {error}
          </p>
        )}
        {rows.length > 0 && (
          <div className="max-h-60 overflow-y-auto space-y-1">
            {rows.map((r) => (
              <div className="text-xs border-b py-2" key={r.row}>
                Row {r.row}: {r.status} · {r.title || r.error}
              </div>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}
