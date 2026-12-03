"use client";
import { useCallback } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  CalendarCheck,
  GripVertical,
  Mail,
  NotebookPen,
  Tag,
  Trash2,
  UserRoundPlus,
  UsersRound,
} from "lucide-react";
import { GlassSelect } from "@/components/glass-select";
import { blankStep, stepLabels, type WorkflowStep } from "@/lib/automation-definition";
import { types } from "@/lib/validation";
const icons = {
  TASK: CalendarCheck,
  ASSIGN: UserRoundPlus,
  ROUND_ROBIN: UsersRound,
  NOTE: NotebookPen,
  ADD_TAG: Tag,
  EMAIL_DRAFT: Mail,
};
export default function WorkflowStepCard({
  id,
  index,
  count,
  step,
  users,
  tags,
  change,
  move,
  remove,
  disabled,
}: {
  id: string;
  index: number;
  count: number;
  step: WorkflowStep;
  users: { id: string; name: string }[];
  tags: { id: string; name: string }[];
  change: (step: WorkflowStep) => void;
  move: (dir: number) => void;
  remove: () => void;
  disabled: boolean;
}) {
  const {
    setNodeRef: drag,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    isDragging,
  } = useDraggable({ id, disabled });
  const { setNodeRef: drop, isOver } = useDroppable({ id, disabled });
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      drag(el);
      drop(el);
    },
    [drag, drop],
  );
  const Icon = icons[step.type];
  return (
    <div
      className="workflow-step-wrapper"
      ref={ref}
      data-step={id}
      data-over={isOver && !isDragging}
      data-dragging={isDragging}
      style={{ transform: CSS.Translate.toString(transform), zIndex: isDragging ? 10 : undefined }}
    >
      <section className="workflow-node action-node" aria-label={`Action step ${index + 1}`}>
        <div className="workflow-node-header">
          <span className="workflow-node-icon action-icon">
            <Icon size={17} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="workflow-eyebrow">Action {index + 1}</p>
            <h3 className="font-semibold text-sm">{stepLabels[step.type]}</h3>
          </div>
          <div className="flex gap-1 items-center">
            <button
              type="button"
              ref={setActivatorNodeRef}
              {...attributes}
              {...listeners}
              className="icon-btn workflow-drag"
              disabled={disabled}
              aria-label={`Drag step ${index + 1}`}
              title="Drag to reorder"
            >
              <GripVertical size={17} />
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={disabled || index === 0}
              aria-label={`Move step ${index + 1} up`}
              onClick={() => move(-1)}
            >
              <ArrowUp size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={disabled || index === count - 1}
              aria-label={`Move step ${index + 1} down`}
              onClick={() => move(1)}
            >
              <ArrowDown size={15} />
            </button>
            <button
              type="button"
              className="icon-btn text-rose-700"
              disabled={disabled || count === 1}
              aria-label={`Remove step ${index + 1}`}
              onClick={remove}
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>
        <div className="workflow-node-fields">
          <label className="workflow-field">
            Action type
            <GlassSelect
              aria-label="Action type"
              value={step.type}
              disabled={disabled}
              onValueChange={(v) => change(blankStep(v as WorkflowStep["type"]))}
            >
              {Object.entries(stepLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </GlassSelect>
          </label>
          {step.type === "TASK" && (
            <>
              <label className="workflow-field">
                Task title
                <input
                  className="field"
                  maxLength={180}
                  value={step.title}
                  onChange={(e) => change({ ...step, title: e.target.value })}
                  disabled={disabled}
                />
              </label>
              <label className="workflow-field">
                Task type
                <GlassSelect
                  aria-label="Task type"
                  value={step.taskType ?? "CALL"}
                  disabled={disabled}
                  onValueChange={(v) => change({ ...step, taskType: v as (typeof types)[number] })}
                >
                  {types.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </GlassSelect>
              </label>
              <label className="workflow-field">
                Follow-up due in hours
                <input
                  className="field"
                  type="number"
                  min={1}
                  max={720}
                  value={step.dueHours || ""}
                  onChange={(e) => change({ ...step, dueHours: Number(e.target.value) })}
                  disabled={disabled}
                />
              </label>
            </>
          )}
          {step.type === "NOTE" && (
            <label className="workflow-field workflow-field-wide">
              Note
              <textarea
                className="field"
                rows={3}
                maxLength={1000}
                value={step.body}
                disabled={disabled}
                onChange={(e) => change({ ...step, body: e.target.value })}
              />
            </label>
          )}
          {step.type === "ASSIGN" && (
            <label className="workflow-field">
              Teammate
              <GlassSelect
                aria-label="Teammate"
                value={step.userId}
                onValueChange={(v) => change({ ...step, userId: v })}
                disabled={disabled}
              >
                <option value="">Choose teammate</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </GlassSelect>
            </label>
          )}
          {step.type === "ROUND_ROBIN" && (
            <p className="workflow-field-wide text-xs muted">
              Assigns to the staff member or manager with the fewest open leads. Falls back to the
              workspace owner.
            </p>
          )}
          {step.type === "ADD_TAG" && (
            <label className="workflow-field">
              Existing tag
              <GlassSelect
                aria-label="Existing tag"
                value={step.tagId}
                onValueChange={(v) => change({ ...step, tagId: v })}
                disabled={disabled}
              >
                <option value="">Choose tag</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </GlassSelect>
              {!tags.length && (
                <span className="text-xs muted">Create a tag on a record first.</span>
              )}
            </label>
          )}
          {step.type === "EMAIL_DRAFT" && (
            <>
              <label className="workflow-field">
                Email subject
                <input
                  className="field"
                  maxLength={180}
                  value={step.subject}
                  disabled={disabled}
                  onChange={(e) => change({ ...step, subject: e.target.value })}
                />
              </label>
              <label className="workflow-field workflow-field-wide">
                Draft message
                <textarea
                  className="field"
                  rows={4}
                  maxLength={4000}
                  value={step.body}
                  disabled={disabled}
                  onChange={(e) => change({ ...step, body: e.target.value })}
                />
                <span className="text-xs muted">
                  Saves a draft for the current assignee or owner. Never sends automatically.
                </span>
              </label>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
