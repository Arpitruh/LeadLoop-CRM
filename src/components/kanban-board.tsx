"use client";
import ScrollRegion from "@/components/scroll-region";
import { GlassSelect } from "@/components/glass-select";
import { useState } from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
} from "@dnd-kit/core";
import { GripVertical, ExternalLink } from "lucide-react";
import type { PipelineView, PipelineStage } from "@/lib/custom-crm";
import { formatMoney } from "@/components/ui";
type LeadCard = {
  id: string;
  title: string;
  stage: string;
  valueMinor: number | null;
  currencyCode: string;
  contact: { name: string };
};
const bg: Record<string, string> = {
  sky: "bg-sky-50",
  violet: "bg-violet-50",
  amber: "bg-amber-50",
  emerald: "bg-emerald-50",
  rose: "bg-rose-50",
  slate: "bg-slate-100",
  teal: "bg-teal-50",
};
function Card({ lead, currency }: { lead: LeadCard; currency: string }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: lead.id,
  });
  return (
    <div ref={setNodeRef} className="pipeline-card" data-dragging={isDragging}>
      <div className="flex justify-between gap-2">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...listeners}
          {...attributes}
          aria-label={`Drag ${lead.title}`}
          className="icon-btn pipeline-drag-handle"
        >
          <GripVertical size={17} />
        </button>
        <Link
          href={`/leads/${lead.id}`}
          title="Open lead"
          className="text-slate-400 hover:text-teal-700"
        >
          <ExternalLink size={15} />
        </Link>
      </div>
      <CardDetails lead={lead} currency={currency} />
    </div>
  );
}
function CardDetails({ lead, currency }: { lead: LeadCard; currency: string }) {
  return (
    <>
      <p className="font-semibold text-sm mt-2 break-words">{lead.title}</p>
      <p className="text-xs muted mt-1 break-words">{lead.contact.name}</p>
      <p className="pipeline-value">
        {lead.valueMinor === null
          ? "No value"
          : formatMoney(lead.valueMinor, lead.currencyCode || currency)}
      </p>
    </>
  );
}
function Column({
  stage,
  items,
  currency,
}: {
  stage: PipelineStage;
  items: LeadCard[];
  currency: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `stage-${stage.id}` });
  const totals = new Map<string, number>();
  for (const item of items) {
    if (item.valueMinor === null) continue;
    const code = item.currencyCode || currency;
    totals.set(code, (totals.get(code) ?? 0) + item.valueMinor);
  }
  const displayedTotal = [...totals].map(([code, amount]) => formatMoney(amount, code)).join(" · ");

  return (
    <section ref={setNodeRef} className="pipeline-column" data-over={isOver}>
      <div className={`pipeline-column-header ${bg[stage.color]}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-xs truncate" title={stage.label}>
            {stage.label}
          </h2>
          <span className="pipeline-count">{items.length}</span>
        </div>
        <p className="text-xs font-medium muted mt-1 truncate" title={displayedTotal || "No value"}>
          {displayedTotal || "No value"}
        </p>
      </div>
      {items.map((l) => (
        <Card key={l.id} lead={l} currency={currency} />
      ))}
      {items.length === 0 && <p className="text-center text-xs muted py-8">Drop leads here</p>}
    </section>
  );
}
export default function KanbanBoard({
  initial,
  currency,
  pipeline,
}: {
  initial: LeadCard[];
  currency: string;
  pipeline: PipelineView;
}) {
  const [leads, setLeads] = useState(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeLead = leads.find((lead) => lead.id === activeId);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  async function changeStage(leadId: string, target: string) {
    const lead = leads.find((l) => l.id === leadId);
    const definition = pipeline.stages.find((s) => s.id === target);
    if (saving || !lead || !definition || lead.stage === target) return;
    const body: { stageId: string; pipelineId: string; lostReason?: string; valueMinor?: number } =
      { stageId: target, pipelineId: pipeline.id };
    if (definition.status === "LOST") {
      const reason = window.prompt("Reason this opportunity was lost:");
      if (!reason?.trim()) return;
      body.lostReason = reason;
    }
    if (definition.status === "WON" && lead.valueMinor === null) {
      const amount = window.prompt(`Won amount in ${currency}:`);
      if (
        amount === null ||
        amount.trim() === "" ||
        !Number.isFinite(Number(amount)) ||
        Number(amount) < 0
      )
        return;
      body.valueMinor = Math.round(Number(amount) * 100);
    }
    const snapshot = [...leads];
    setLeads((ls) => ls.map((l) => (l.id === leadId ? { ...l, stage: target } : l)));
    setSaving(true);
    setError("");
    try {
      const r = await fetch(`/api/v1/leads/${leadId}/stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error?.message || "Could not move lead");
    } catch (e) {
      setLeads(snapshot);
      setError(e instanceof Error ? e.message : "Move failed");
    } finally {
      setSaving(false);
    }
  }
  function dragEnd(e: DragEndEvent) {
    setActiveId(null);
    const over = String(e.over?.id || "");
    if (over.startsWith("stage-")) changeStage(String(e.active.id), over.slice(6));
  }
  return (
    <>
      <div className="flex flex-wrap gap-3 items-center justify-between mb-4">
        <p className="text-xs muted">
          Drag cards between stages, or use the stage selector for keyboard access.
        </p>
        {saving && <span className="text-xs text-teal-700 font-semibold">Saving…</span>}
      </div>
      {error && (
        <p role="alert" className="text-sm text-rose-700 bg-rose-50 p-3 mb-4 rounded-lg">
          {error}
        </p>
      )}
      <DndContext
        id="leadloop-pipeline"
        sensors={sensors}
        onDragStart={({ active }) => setActiveId(String(active.id))}
        onDragCancel={() => setActiveId(null)}
        onDragEnd={dragEnd}
      >
        <ScrollRegion label="Pipeline board" variant="board">
          <div className="pipeline-columns">
            {pipeline.stages.map((s) => (
              <Column
                key={s.id}
                stage={s}
                items={leads.filter((l) => l.stage === s.id)}
                currency={currency}
              />
            ))}
          </div>
        </ScrollRegion>
        <DragOverlay dropAnimation={null}>
          {activeLead && (
            <div className="pipeline-card pipeline-drag-overlay" aria-hidden="true">
              <GripVertical size={17} className="muted" />
              <CardDetails lead={activeLead} currency={currency} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
      <div className="card p-5 mt-3">
        <h2 className="heading text-base mb-3">Keyboard-friendly quick move</h2>
        <div className="space-y-2">
          {leads.slice(0, 30).map((l) => (
            <div
              key={l.id}
              className="flex gap-3 justify-between items-center text-sm border-b border-slate-50 py-2"
            >
              <span className="truncate">
                {l.contact.name} · {l.title}
              </span>
              <GlassSelect
                aria-label={`Move ${l.title}`}
                className="field max-w-[160px] text-xs"
                value={l.stage}
                onValueChange={(nextValue) => changeStage(l.id, nextValue)}
              >
                {pipeline.stages.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.label}
                  </option>
                ))}
              </GlassSelect>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
