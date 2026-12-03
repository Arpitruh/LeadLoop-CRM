"use client";
import { useCallback, useState, type ReactNode } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  GripVertical,
  HelpCircle,
  LayoutGrid,
  RotateCcw,
  Check,
} from "lucide-react";
import {
  dashboardWidgets,
  moveWidget,
  normalizeDashboard,
  type WidgetId,
} from "@/lib/dashboard-layout";
import { useHydrated, useUiPreference } from "@/lib/ui-preferences";
import WorkspaceTour from "./workspace-tour";

function Widget({
  id,
  children,
  editing,
  earlier,
  later,
  hide,
}: {
  id: WidgetId;
  children: ReactNode;
  editing: boolean;
  earlier?: () => void;
  later?: () => void;
  hide?: () => void;
}) {
  const widget = dashboardWidgets.find((item) => item.id === id)!;
  const {
    setNodeRef: setDraggableRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    isDragging,
    transform,
  } = useDraggable({ id, disabled: !editing });
  const { setNodeRef: setDroppableRef, isOver } = useDroppable({ id, disabled: !editing });
  const setNode = useCallback(
    (node: HTMLDivElement | null) => {
      setDraggableRef(node);
      setDroppableRef(node);
    },
    [setDraggableRef, setDroppableRef],
  );
  return (
    <div
      ref={setNode}
      data-widget={id}
      className="dashboard-widget"
      data-wide={widget.wide}
      data-editing={editing}
      data-over={isOver && !isDragging}
      style={{
        transform: CSS.Translate.toString(transform),
        zIndex: isDragging ? 5 : undefined,
      }}
    >
      {editing && (
        <div className="dashboard-widget-controls">
          <button
            ref={setActivatorNodeRef}
            type="button"
            className="icon-btn dashboard-grip"
            {...attributes}
            {...listeners}
            aria-label={`Drag ${widget.label}`}
            title="Drag to rearrange"
          >
            <GripVertical size={17} />
          </button>
          <span className="font-semibold text-xs flex-1">{widget.label}</span>
          <button
            type="button"
            className="icon-btn"
            disabled={!earlier}
            aria-label={`Move ${widget.label} earlier`}
            title="Move earlier"
            onClick={earlier}
          >
            <ArrowUp size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={!later}
            aria-label={`Move ${widget.label} later`}
            title="Move later"
            onClick={later}
          >
            <ArrowDown size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={!hide}
            aria-label={`Hide ${widget.label}`}
            title="Hide widget"
            onClick={hide}
          >
            <EyeOff size={15} />
          </button>
        </div>
      )}
      {children}
    </div>
  );
}

export default function DashboardLayout({
  preferenceScope,
  widgets,
}: {
  preferenceScope: string;
  widgets: Record<WidgetId, ReactNode>;
}) {
  const [editing, setEditing] = useState(false);
  const [tour, setTour] = useState(false);
  const hydrated = useHydrated();
  const [preference, setPreference] = useUiPreference(
    "leadloop:dashboard:v1:" + preferenceScope,
    normalizeDashboard,
  );
  const visible = preference.order.filter((id) => !preference.hidden.includes(id));
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  return (
    <section aria-label="Dashboard widgets">
      <div className="dashboard-layout-toolbar">
        <p className="text-xs muted">
          {editing
            ? "Drag widgets to arrange them, or use the arrow buttons. Changes are saved on this device."
            : "Your personal overview"}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!hydrated}
            onClick={() => setTour(true)}
          >
            <HelpCircle size={15} /> Take a tour
          </button>
          {editing && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPreference(normalizeDashboard(undefined))}
            >
              <RotateCcw size={15} /> Reset layout
            </button>
          )}
          <button
            type="button"
            className={editing ? "btn btn-primary" : "btn btn-secondary"}
            aria-pressed={editing}
            disabled={!hydrated}
            onClick={() => setEditing(!editing)}
          >
            {editing ? <Check size={15} /> : <LayoutGrid size={15} />}{" "}
            {editing ? "Done" : "Customize dashboard"}
          </button>
        </div>
      </div>
      {editing && preference.hidden.length > 0 && (
        <div className="dashboard-hidden-widgets">
          <span className="text-xs muted font-semibold">Hidden widgets</span>
          {dashboardWidgets
            .filter((widget) => preference.hidden.includes(widget.id))
            .map((widget) => (
              <button
                key={widget.id}
                type="button"
                className="btn btn-secondary"
                onClick={() =>
                  setPreference((old) => ({
                    ...old,
                    hidden: old.hidden.filter((id) => id !== widget.id),
                  }))
                }
              >
                <Eye size={14} /> Show {widget.label}
              </button>
            ))}
        </div>
      )}
      <DndContext
        id="dashboard-layout"
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (over && active.id !== over.id)
            setPreference((old) => moveWidget(old, active.id as WidgetId, over.id as WidgetId));
        }}
      >
        <div className="dashboard-widget-grid">
          {visible.map((id, index) => (
            <Widget
              key={id}
              id={id}
              editing={editing}
              earlier={
                index > 0
                  ? () => setPreference((old) => moveWidget(old, id, visible[index - 1]))
                  : undefined
              }
              later={
                index < visible.length - 1
                  ? () => setPreference((old) => moveWidget(old, id, visible[index + 1]))
                  : undefined
              }
              hide={
                visible.length > 1
                  ? () => setPreference((old) => ({ ...old, hidden: [...old.hidden, id] }))
                  : undefined
              }
            >
              {widgets[id]}
            </Widget>
          ))}
        </div>
      </DndContext>
      {tour && <WorkspaceTour close={() => setTour(false)} />}
    </section>
  );
}
