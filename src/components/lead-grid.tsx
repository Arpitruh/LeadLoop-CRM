"use client";
import ScrollRegion from "@/components/scroll-region";
import { GlassSelect } from "@/components/glass-select";
import { useCallback, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, MoreHorizontal, Pencil, Pin, Trash2, UserRound } from "lucide-react";
import { Avatar, StagePill, formatMoney, formatDate, sourceName, stageName } from "./ui";
import RecordPreview from "./record-preview";
import LeadColumnControls from "./lead-column-controls";
import LeadRowMenu from "./lead-row-menu";
import { useUiPreference } from "@/lib/ui-preferences";
import {
  normalizeColumns,
  orderedColumns,
  columnWidth,
  type ColumnId,
  type LeadColumn,
} from "@/lib/lead-column-layout";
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
  preferenceScope,
}: {
  rows: LeadRow[];
  currency: string;
  timezone: string;
  pipelines: PipelineView[];
  staff: { id: string; name: string }[];
  canAssign: boolean;
  canArchive: boolean;
  preferenceScope: string;
}) {
  const [selected, setSelected] = useState<string[]>([]),
    [preview, setPreview] = useState<string | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [assignee, setAssignee] = useState("");
  const router = useRouter();
  const [layout, updateLayout] = useUiPreference(
    "leadloop:columns:v1:" + preferenceScope,
    normalizeColumns,
  );
  const [draftWidth, setDraftWidth] = useState<{ id: ColumnId; width: number } | null>(null);
  const resize = useRef<{
    id: ColumnId;
    start: number;
    width: number;
    min: number;
    max: number;
  } | null>(null);
  const [rowMenu, setRowMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const menuOpener = useRef<HTMLButtonElement | null>(null);
  const [feedback, setFeedback] = useState("");
  const closeMenu = useCallback(() => {
    setRowMenu(null);
    menuOpener.current?.focus({ preventScroll: true });
  }, []);
  const canSelect = canAssign || canArchive;
  const columns = orderedColumns(layout);
  function width(column: LeadColumn) {
    return draftWidth?.id === column.id ? draftWidth.width : columnWidth(column, layout);
  }
  const totalWidth = columns.reduce((sum, column) => sum + width(column), canSelect ? 48 : 0);
  function pinnedStyle(column: LeadColumn): CSSProperties | undefined {
    if (!layout.pinned.includes(column.id)) return undefined;
    const left = columns
      .filter((c) => layout.pinned.includes(c.id))
      .slice(0, layout.pinned.indexOf(column.id))
      .reduce((sum, c) => sum + width(c), canSelect ? 48 : 0);
    return { "--column-left": left + "px" } as CSSProperties;
  }
  function toggleRow(id: string) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id],
    );
  }
  function saveWidth(id: ColumnId, width: number) {
    updateLayout((old) => ({ ...old, widths: { ...old.widths, [id]: width } }));
  }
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

  function renderCell(l: LeadRow, id: ColumnId) {
    const pipeline = pipelines.find((p) => p.id === (l.pipelineId ?? ""));
    switch (id) {
      case "contact":
        return (
          <button
            className="flex items-center gap-2 text-left min-w-0 w-full"
            onClick={() => setPreview(l.id)}
          >
            <Avatar name={l.contact.name} />
            <span className="min-w-0 break-words">
              <strong className="text-sm font-semibold">{l.contact.name}</strong>
              <span className="block muted text-xs">
                {l.contact.company?.name ?? l.contact.email ?? "—"}
              </span>
            </span>
          </button>
        );
      case "opportunity":
        return (
          <EditableCell
            label={`title for ${l.contact.name}`}
            value={l.title}
            onSave={(title) => request(`/api/v1/leads/${l.id}`, "PATCH", { title })}
          />
        );
      case "source":
        return (
          <span className={`pill source-chip source-${l.source.toLowerCase()}`}>
            {sourceName[l.source]}
          </span>
        );
      case "stage":
        return (
          <>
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
                    if (v === null || !v.trim() || !Number.isFinite(Number(v)) || Number(v) < 0)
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
          </>
        );
      case "value":
        return (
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
        );
      case "tags":
        return (
          <div className="flex gap-1 flex-wrap min-w-[105px]">
            {l.tags.map((t) => (
              <span key={t.tag.name} className="pill tag-chip">
                {t.tag.name}
              </span>
            ))}
          </div>
        );
      case "created":
        return <span className="muted whitespace-nowrap">{formatDate(l.createdAt, timezone)}</span>;
      case "record":
        return (
          <div className="flex items-center gap-1">
            <Link
              href={`/leads/${l.id}`}
              aria-label={`Open record for ${l.contact.name}`}
              className="icon-btn"
            >
              <ArrowUpRight size={16} />
            </Link>
            <button
              className="icon-btn"
              type="button"
              aria-label={`Actions for ${l.contact.name}`}
              data-row-menu
              aria-haspopup="menu"
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                menuOpener.current = e.currentTarget;
                setRowMenu({ id: l.id, x: box.left, y: box.bottom + 4 });
              }}
            >
              <MoreHorizontal size={16} />
            </button>
          </div>
        );
    }
  }

  const all = rows.length > 0 && rows.every((r) => selected.includes(r.id));
  const menuRow = rows.find((r) => r.id === rowMenu?.id);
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
      <div className="flex items-center justify-between gap-2 flex-wrap px-4 py-2 border-b border-slate-100">
        <p className="text-xs muted">
          {columns.length} visible columns
          {layout.pinned.length ? ` · ${layout.pinned.length} pinned` : ""}
        </p>
        <LeadColumnControls layout={layout} update={updateLayout} />
      </div>
      {feedback && (
        <p role="status" className="p-2 text-xs muted">
          {feedback}
        </p>
      )}
      <ScrollRegion
        label="Leads"
        viewportClassName="lead-table-scroll"
        onViewportScroll={() => {
          if (rowMenu) setRowMenu(null);
        }}
      >
        <table
          className="table spreadsheet lead-custom-table"
          aria-label="Leads table"
          style={{ width: totalWidth }}
        >
          <colgroup>
            {canSelect && <col style={{ width: 48 }} />}
            {columns.map((column) => (
              <col key={column.id} style={{ width: width(column) }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {canSelect && (
                <th className={layout.pinned.length ? "lead-pin-cell lead-pin-check" : ""}>
                  <input
                    type="checkbox"
                    aria-label="Select all visible leads"
                    checked={all}
                    onChange={() => setSelected(all ? [] : rows.map((r) => r.id))}
                  />
                </th>
              )}
              {columns.map((column) => {
                const pinned = layout.pinned.includes(column.id);
                const max = pinned ? 300 : 480;
                return (
                  <th
                    key={column.id}
                    className={pinned ? "lead-pin-cell" : ""}
                    style={pinnedStyle(column)}
                    scope="col"
                  >
                    <span className="flex items-center gap-1">
                      {pinned && <Pin size={11} aria-hidden="true" />}
                      {column.label}
                      {column.id === "value" ? ` (${currency})` : ""}
                    </span>
                    <div
                      role="separator"
                      aria-orientation="vertical"
                      tabIndex={0}
                      className="column-resize-handle"
                      aria-label={`Resize ${column.label} column`}
                      aria-valuemin={column.min}
                      aria-valuemax={max}
                      aria-valuenow={width(column)}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        resize.current = {
                          id: column.id,
                          start: e.clientX,
                          width: width(column),
                          min: column.min,
                          max,
                        };
                      }}
                      onPointerMove={(e) => {
                        const r = resize.current;
                        if (r?.id === column.id)
                          setDraftWidth({
                            id: r.id,
                            width: Math.round(
                              Math.max(r.min, Math.min(r.max, r.width + e.clientX - r.start)),
                            ),
                          });
                      }}
                      onPointerUp={(e) => {
                        const r = resize.current;
                        if (r?.id !== column.id) return;
                        const final = Math.round(
                          Math.max(r.min, Math.min(r.max, r.width + e.clientX - r.start)),
                        );
                        resize.current = null;
                        setDraftWidth(null);
                        saveWidth(column.id, final);
                      }}
                      onPointerCancel={() => {
                        resize.current = null;
                        setDraftWidth(null);
                      }}
                      onDoubleClick={() => saveWidth(column.id, column.width)}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                          e.preventDefault();
                          saveWidth(
                            column.id,
                            Math.max(
                              column.min,
                              Math.min(max, width(column) + (e.key === "ArrowRight" ? 12 : -12)),
                            ),
                          );
                        }
                      }}
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => (
              <tr
                key={l.id}
                onContextMenu={(e) => {
                  if ((e.target as HTMLElement).closest("input,textarea,select,[contenteditable]"))
                    return;
                  e.preventDefault();
                  menuOpener.current =
                    e.currentTarget.querySelector<HTMLButtonElement>("[data-row-menu]");
                  setRowMenu({ id: l.id, x: e.clientX, y: e.clientY });
                }}
              >
                {canSelect && (
                  <td className={layout.pinned.length ? "lead-pin-cell lead-pin-check" : ""}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${l.contact.name}`}
                      checked={selected.includes(l.id)}
                      onChange={() => toggleRow(l.id)}
                    />
                  </td>
                )}
                {columns.map((column) => (
                  <td
                    key={column.id}
                    className={layout.pinned.includes(column.id) ? "lead-pin-cell" : ""}
                    style={pinnedStyle(column)}
                    title={column.id === "value" ? formatMoney(l.valueMinor, currency) : undefined}
                  >
                    {renderCell(l, column.id)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      {rowMenu && menuRow && (
        <LeadRowMenu
          x={rowMenu.x}
          y={rowMenu.y}
          close={closeMenu}
          openRecord={() => {
            closeMenu();
            router.push(`/leads/${menuRow.id}`);
          }}
          preview={() => {
            closeMenu();
            setPreview(menuRow.id);
          }}
          select={
            canSelect
              ? () => {
                  toggleRow(menuRow.id);
                  closeMenu();
                }
              : undefined
          }
          copy={() => {
            closeMenu();
            if (!navigator.clipboard) {
              setFeedback("Clipboard is unavailable.");
              return;
            }
            void navigator.clipboard.writeText(menuRow.title).then(
              () => setFeedback("Opportunity title copied."),
              () => setFeedback("Clipboard is unavailable."),
            );
          }}
        />
      )}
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
