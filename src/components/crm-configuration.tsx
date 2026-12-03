"use client";
import { GlassSelect } from "@/components/glass-select";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import {
  colors,
  fieldTypes,
  statuses,
  STANDARD_PIPELINE,
  type FieldView,
  type PipelineStage,
  type PipelineView,
} from "@/lib/custom-crm";

function StageRow({
  stage,
  locked,
  update,
  remove,
  move,
}: {
  stage: PipelineStage;
  locked: boolean;
  update: (s: PipelineStage) => void;
  remove: () => void;
  move: (delta: number) => void;
}) {
  const { attributes, listeners, setNodeRef: dragRef } = useDraggable({ id: stage.id });
  const { setNodeRef: dropRef, isOver } = useDroppable({ id: stage.id });
  return (
    <div
      ref={dropRef}
      className={`flex flex-wrap items-center gap-2 p-3 border rounded-xl ${isOver ? "border-teal-600" : "border-slate-200"}`}
    >
      <button
        ref={dragRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Drag ${stage.label}`}
        className="cursor-grab touch-none"
      >
        <GripVertical size={18} />
      </button>
      <input
        aria-label="Stage name"
        className="field flex-1 min-w-[110px]"
        required
        maxLength={60}
        value={stage.label}
        onChange={(e) => update({ ...stage, label: e.target.value })}
      />
      <GlassSelect
        aria-label="Reporting category"
        className="field w-auto"
        disabled={locked}
        value={stage.status}
        onValueChange={(nextValue) =>
          update({ ...stage, status: nextValue as PipelineStage["status"] })
        }
      >
        {statuses.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </GlassSelect>
      <GlassSelect
        aria-label="Stage color"
        className="field w-auto"
        value={stage.color}
        onValueChange={(nextValue) =>
          update({ ...stage, color: nextValue as PipelineStage["color"] })
        }
      >
        {colors.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </GlassSelect>
      <button
        className="btn btn-secondary"
        type="button"
        aria-label={`Move ${stage.label} up`}
        onClick={() => move(-1)}
      >
        ↑
      </button>
      <button
        className="btn btn-secondary"
        type="button"
        aria-label={`Move ${stage.label} down`}
        onClick={() => move(1)}
      >
        ↓
      </button>
      {!locked && (
        <button type="button" className="btn btn-secondary" onClick={remove}>
          Remove
        </button>
      )}
    </div>
  );
}
export default function CrmConfiguration({
  pipelines,
  fields,
  canEdit,
}: {
  pipelines: PipelineView[];
  fields: FieldView[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<PipelineView | null>(null);
  const [field, setField] = useState<FieldView | null>(null);
  const [options, setOptions] = useState("");
  const [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  async function save(payload: unknown, done: () => void) {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const r = await fetch("/api/v1/configuration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.message || "Could not save configuration");
      done();
      setMessage("Configuration saved");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setBusy(false);
    }
  }
  function move(from: number, to: number) {
    setDraft((d) => {
      if (!d || to < 0 || to >= d.stages.length || from === to) return d;
      const stages = [...d.stages];
      stages.splice(to, 0, ...stages.splice(from, 1));
      return { ...d, stages };
    });
  }
  function dragEnd(e: DragEndEvent) {
    if (draft && e.over)
      move(
        draft.stages.findIndex((s) => s.id === e.active.id),
        draft.stages.findIndex((s) => s.id === e.over?.id),
      );
  }
  const original = pipelines.find((p) => p.id === draft?.id && p.id);
  return (
    <div className="space-y-5">
      <section className="card p-5">
        <div className="flex flex-wrap justify-between gap-3">
          <div>
            <h2 className="heading text-xl">Sales pipelines</h2>
            <p className="muted text-sm mt-1">
              Create specialized pipelines. Standard sales continues to receive public enquiries.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                setDraft({
                  ...STANDARD_PIPELINE,
                  name: "New pipeline",
                  stages: STANDARD_PIPELINE.stages.map((s) => ({ ...s, id: crypto.randomUUID() })),
                })
              }
            >
              New pipeline
            </button>
          )}
        </div>
        <div className="mt-4 space-y-3">
          {pipelines.map((p) => (
            <div key={p.id} className="border rounded-xl p-4">
              <div className="flex justify-between gap-3">
                <p className="font-semibold">
                  {p.name} {!p.id && <span className="text-xs muted">(default)</span>}
                </p>
                {canEdit && p.id && (
                  <button className="text-teal-700 text-sm font-bold" onClick={() => setDraft(p)}>
                    Edit
                  </button>
                )}
              </div>
              <p className="text-xs muted mt-2">{p.stages.map((s) => s.label).join(" → ")}</p>
            </div>
          ))}
        </div>
        {draft && canEdit && (
          <form
            className="mt-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save(
                {
                  kind: "pipeline",
                  id: draft.id || undefined,
                  revision: draft.revision,
                  value: { name: draft.name, stages: draft.stages },
                },
                () => setDraft(null),
              );
            }}
          >
            <label className="label" htmlFor="pipeline-name">
              Pipeline name
            </label>
            <input
              id="pipeline-name"
              className="field"
              required
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
            <p className="text-xs muted">
              Drag or use arrows to reorder. Saved categories and stage IDs cannot be deleted; this
              protects existing leads.
            </p>
            <DndContext id="pipeline-stage-settings" sensors={sensors} onDragEnd={dragEnd}>
              {draft.stages.map((s, i) => (
                <StageRow
                  key={s.id}
                  stage={s}
                  locked={Boolean(original?.stages.some((o) => o.id === s.id))}
                  update={(value) =>
                    setDraft((d) =>
                      d ? { ...d, stages: d.stages.map((x) => (x.id === s.id ? value : x)) } : d,
                    )
                  }
                  remove={() =>
                    setDraft((d) =>
                      d ? { ...d, stages: d.stages.filter((x) => x.id !== s.id) } : d,
                    )
                  }
                  move={(delta) => move(i, i + delta)}
                />
              ))}
            </DndContext>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={draft.stages.length >= 20}
                onClick={() =>
                  setDraft({
                    ...draft,
                    stages: [
                      ...draft.stages,
                      {
                        id: crypto.randomUUID(),
                        label: "New stage",
                        status: "CONTACTED",
                        color: "teal",
                      },
                    ],
                  })
                }
              >
                Add stage
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Save pipeline
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
      <section className="card p-5">
        <div className="flex flex-wrap justify-between gap-3">
          <div>
            <h2 className="heading text-xl">Custom fields</h2>
            <p className="muted text-sm mt-1">
              Capture business-specific details for leads and contacts.
            </p>
          </div>
          {canEdit && (
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                setField({
                  id: "",
                  label: "",
                  entity: "LEAD",
                  type: "TEXT",
                  required: false,
                  options: [],
                });
                setOptions("");
              }}
            >
              New field
            </button>
          )}
        </div>
        <div className="mt-4 space-y-3">
          {fields.length === 0 && <p className="muted text-sm">No custom fields yet.</p>}
          {fields.map((f) => (
            <div
              className="flex justify-between items-center gap-3 border p-3 rounded-xl"
              key={f.id}
            >
              <div>
                <p className="font-semibold text-sm">
                  {f.label}
                  {f.required ? " *" : ""}
                </p>
                <p className="text-xs muted">
                  {f.entity} · {f.type}
                </p>
              </div>
              {canEdit && (
                <button
                  className="text-teal-700 font-bold text-sm"
                  onClick={() => {
                    setField(f);
                    setOptions(f.options.join("\n"));
                  }}
                >
                  Edit
                </button>
              )}
            </div>
          ))}
        </div>
        {field && canEdit && (
          <form
            className="mt-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save(
                {
                  kind: "field",
                  id: field.id || undefined,
                  value: {
                    ...field,
                    options:
                      field.type === "SELECT"
                        ? options
                            .split("\n")
                            .map((x) => x.trim())
                            .filter(Boolean)
                        : [],
                  },
                },
                () => setField(null),
              );
            }}
          >
            <label className="label" htmlFor="field-name">
              Field name
            </label>
            <input
              id="field-name"
              className="field"
              maxLength={80}
              required
              value={field.label}
              onChange={(e) => setField({ ...field, label: e.target.value })}
            />
            <label className="label" htmlFor="field-entity">
              Applies to
            </label>
            <GlassSelect
              id="field-entity"
              className="field"
              disabled={Boolean(field.id)}
              value={field.entity}
              onValueChange={(nextValue) =>
                setField({ ...field, entity: nextValue as FieldView["entity"] })
              }
            >
              <option value="LEAD">Lead</option>
              <option value="CONTACT">Contact</option>
            </GlassSelect>
            <label className="label" htmlFor="field-type">
              Type
            </label>
            <GlassSelect
              id="field-type"
              className="field"
              disabled={Boolean(field.id)}
              value={field.type}
              onValueChange={(nextValue) =>
                setField({ ...field, type: nextValue as FieldView["type"] })
              }
            >
              {fieldTypes.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </GlassSelect>
            {field.type === "SELECT" && (
              <>
                <label className="label" htmlFor="field-options">
                  Options (one per line)
                </label>
                <textarea
                  id="field-options"
                  required
                  className="field"
                  rows={4}
                  value={options}
                  onChange={(e) => setOptions(e.target.value)}
                />
              </>
            )}
            <label className="flex gap-2 items-center text-sm">
              <input
                type="checkbox"
                checked={field.required}
                onChange={(e) => setField({ ...field, required: e.target.checked })}
              />{" "}
              Required for manual entry
            </label>
            <div className="flex gap-2">
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Save field
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setField(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
      {error && (
        <p role="alert" className="bg-rose-50 text-rose-700 p-3 rounded-xl">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-teal-700">
          {message}
        </p>
      )}
    </div>
  );
}
