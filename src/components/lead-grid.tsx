"use client";
import { GlassSelect } from "@/components/glass-select";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Pencil, Trash2, UserRound } from "lucide-react";
import { Avatar, StagePill, formatMoney, formatDate, sourceName, stageName } from "./ui";
import RecordPreview from "./record-preview";
import type { PipelineView } from "@/lib/custom-crm";
type LeadRow = {
  id: string;
  title: string;
  stage: string;
  source: string;
  valueMinor: number | null;
  createdAt: Date | string;
  pipelineId: string | null;
  pipelineStageId: string | null;
  contact: {
    name: string;
    email: string | null;
    phoneE164: string | null;
    company: { name: string } | null;
  };
  tags: { tag: { name: string } }[];
};
function EditableCell({
  value,
  label,
  onSave,
  type = "text",
}: {
  value: string;
  label: string;
  onSave: (value: string) => Promise<void>;
  type?: "text" | "number";
}) {
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState(value),
    [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try {
      await onSave(draft);
      setEditing(false);
    } catch {
    } finally {
      setBusy(false);
    }
  }
  return editing ? (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex gap-1 min-w-[130px]"
    >
      <input
        autoFocus
        className="field"
        type={type}
        min={type === "number" ? 0 : undefined}
        step={type === "number" ? "0.01" : undefined}
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditing(false);
        }}
      />
      <button className="btn btn-secondary" disabled={busy}>
        ✓
      </button>
      <button type="button" aria-label="Cancel edit" onClick={() => setEditing(false)}>
        ×
      </button>
    </form>
  ) : (
    <button
      className="cell-edit"
      onClick={() => {
        setDraft(value);
        setEditing(true);
      }}
      aria-label={`Edit ${label}`}
    >
      <span>{value || "—"}</span>
      <Pencil size={12} />
    </button>
  );
}
export default function LeadGrid({
  rows,
  currency,
  timezone,
  pipelines,
  staff,
  canAssign,
  canArchive,
}: {
  rows: LeadRow[];
  currency: string;
  timezone: string;
  pipelines: PipelineView[];
  staff: { id: string; name: string }[];
  canAssign: boolean;
  canArchive: boolean;
}) {
  const [selected, setSelected] = useState<string[]>([]),
    [preview, setPreview] = useState<string | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [assignee, setAssignee] = useState("");
  const router = useRouter();
  async function request(url: string, method: string, data: unknown) {
    setError("");
    try {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error?.message ?? "Unable to save");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save");
      throw e;
    }
  }
  async function bulk(action: "archive" | "assign") {
    if (action === "archive" && !window.confirm(`Archive ${selected.length} selected leads?`))
      return;
    setBusy(true);
    try {
      await request("/api/v1/leads/bulk", "POST", {
        ids: selected,
        action,
        ...(action === "assign" ? { assignee: assignee || null } : {}),
      });
      setSelected([]);
    } catch {
    } finally {
      setBusy(false);
    }
  }
  const all = rows.length > 0 && rows.every((r) => selected.includes(r.id));
  return (
    <>
      {error && (
        <p role="alert" className="text-rose-700 p-3 border-b border-slate-200">
          {error}
        </p>
      )}
      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 p-3 bg-teal-50">
          <strong>{selected.length} selected</strong>
          {canAssign && (
            <>
              <GlassSelect
                className="field max-w-48"
                aria-label="Bulk assignee"
                value={assignee}
                onValueChange={(nextValue) => setAssignee(nextValue)}
              >
                <option value="">Unassigned</option>
                {staff.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.name}
                  </option>
                ))}
              </GlassSelect>
              <button
                disabled={busy}
                className="btn btn-secondary"
                onClick={() => void bulk("assign")}
              >
                <UserRound size={14} /> Assign
              </button>
            </>
          )}
          {canArchive && (
            <button className="btn btn-danger" disabled={busy} onClick={() => void bulk("archive")}>
              <Trash2 size={14} /> Archive
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => setSelected([])}>
            Clear
          </button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="table spreadsheet">
          <thead>
            <tr>
              {(canAssign || canArchive) && (
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all visible leads"
                    checked={all}
                    onChange={() => setSelected(all ? [] : rows.map((r) => r.id))}
                  />
                </th>
              )}
              <th>Contact</th>
              <th>Opportunity</th>
              <th>Source</th>
              <th>Stage</th>
              <th>Value ({currency})</th>
              <th>Tags</th>
              <th>Created</th>
              <th>Record</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => {
              const pipeline = pipelines.find((p) => p.id === (l.pipelineId ?? ""));
              return (
                <tr key={l.id}>
                  {(canAssign || canArchive) && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${l.contact.name}`}
                        checked={selected.includes(l.id)}
                        onChange={() =>
                          setSelected((prev) =>
                            prev.includes(l.id)
                              ? prev.filter((id) => id !== l.id)
                              : [...prev, l.id],
                          )
                        }
                      />
                    </td>
                  )}
                  <td>
                    <button
                      className="flex items-center gap-2 text-left min-w-[160px]"
                      onClick={() => setPreview(l.id)}
                    >
                      <Avatar name={l.contact.name} />
                      <span>
                        <strong className="text-sm font-semibold">{l.contact.name}</strong>
                        <span className="block muted text-xs">
                          {l.contact.company?.name ?? l.contact.email ?? "—"}
                        </span>
                      </span>
                    </button>
                  </td>
                  <td>
                    <EditableCell
                      label={`title for ${l.contact.name}`}
                      value={l.title}
                      onSave={(title) => request(`/api/v1/leads/${l.id}`, "PATCH", { title })}
                    />
                  </td>
                  <td>
                    <span className={`pill source-chip source-${l.source.toLowerCase()}`}>
                      {sourceName[l.source]}
                    </span>
                  </td>
                  <td>
                    <div className="relative flex items-center gap-1 min-w-[112px]">
                      <StagePill stage={l.stage} />
                      <GlassSelect
                        aria-label={`Stage for ${l.contact.name}`}
                        className="stage-select"
                        iconOnly
                        value={l.pipelineStageId ?? l.stage}
                        onValueChange={async (nextValue) => {
                          const stageId = nextValue,
                            target = pipeline?.stages.find((s) => s.id === stageId);
                          if (!target) return;
                          let lostReason: string | undefined;
                          let valueMinor: number | undefined;
                          if (target.status === "LOST") {
                            lostReason = window.prompt("Reason for loss") ?? "";
                            if (!lostReason.trim()) return;
                          }
                          if (target.status === "WON" && l.valueMinor === null) {
                            const v = window.prompt(`Won value (${currency})`);
                            if (
                              v === null ||
                              !v.trim() ||
                              !Number.isFinite(Number(v)) ||
                              Number(v) < 0
                            )
                              return;
                            valueMinor = Math.round(Number(v) * 100);
                          }
                          try {
                            await request(`/api/v1/leads/${l.id}/stage`, "PATCH", {
                              stageId,
                              pipelineId: pipeline?.id,
                              lostReason,
                              valueMinor,
                            });
                          } catch {}
                        }}
                      >
                        {pipeline?.stages.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label ?? stageName[s.status]}
                          </option>
                        ))}
                      </GlassSelect>
                    </div>
                    {l.pipelineId && <span className="text-[10px] muted">{pipeline?.name}</span>}
                  </td>
                  <td title={formatMoney(l.valueMinor, currency)}>
                    <EditableCell
                      label={`value for ${l.contact.name}`}
                      value={l.valueMinor === null ? "" : String(l.valueMinor / 100)}
                      type="number"
                      onSave={(v) =>
                        request(`/api/v1/leads/${l.id}`, "PATCH", {
                          valueMinor: v.trim() === "" ? null : Math.round(Number(v) * 100),
                        })
                      }
                    />
                  </td>
                  <td>
                    <div className="flex gap-1 flex-wrap min-w-[105px]">
                      {l.tags.map((t) => (
                        <span key={t.tag.name} className="pill tag-chip">
                          {t.tag.name}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="muted whitespace-nowrap">{formatDate(l.createdAt, timezone)}</td>
                  <td>
                    <Link
                      href={`/leads/${l.id}`}
                      aria-label={`Open record for ${l.contact.name}`}
                      className="icon-btn"
                    >
                      <ArrowUpRight size={16} />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {preview && (
        <RecordPreview
          key={preview}
          id={preview}
          close={() => setPreview(null)}
          currency={currency}
          timezone={timezone}
        />
      )}
    </>
  );
}
