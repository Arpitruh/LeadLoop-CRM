"use client";
import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Search,
  LayoutDashboard,
  Table2,
  KanbanSquare,
  CalendarCheck2,
  Sparkles,
  X,
} from "lucide-react";

export const tourSteps = [
  {
    title: "Your workspace at a glance",
    description:
      "Start in Overview. Customize the dashboard to arrange the widgets you care about, hide the rest, and restore the default layout any time.",
    icon: LayoutDashboard,
    href: "/dashboard",
    action: "Open overview",
  },
  {
    title: "Find anything, from anywhere",
    description:
      "Press Ctrl + K (Cmd + K on Mac) to search actions and visible CRM records. Use the arrow keys and Enter to open a result.",
    icon: Search,
    href: null,
    action: "",
  },
  {
    title: "Make the lead grid yours",
    description:
      "Choose columns, pin important properties, and drag the header dividers to resize them. Right-click a row or use its more button to preview or open the record.",
    icon: Table2,
    href: "/leads",
    action: "Open leads",
  },
  {
    title: "Keep every deal moving",
    description:
      "Move opportunities through their pipeline stages. Open any record to find its contact information, notes and activity timeline.",
    icon: KanbanSquare,
    href: "/board",
    action: "Open pipeline",
  },
  {
    title: "Stay on top of follow-ups",
    description:
      "Review what is due today, complete tasks, and schedule the next conversation from a lead record.",
    icon: CalendarCheck2,
    href: "/tasks",
    action: "Open follow-ups",
  },
];

export default function WorkspaceTour({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const step = tourSteps[index];
  useLayoutEffect(() => {
    const dialog = ref.current;
    // Native dialog removal handles unmount. Closing in effect cleanup would
    // dispatch onClose during the development Strict Mode effect replay.
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="glass-dialog workspace-tour"
      aria-label="Workspace tour"
      onClose={close}
      onClick={(event) => {
        if (event.target === event.currentTarget) ref.current?.close();
      }}
    >
      <div className="p-5 sm:p-7">
        <div className="flex items-center justify-between gap-2">
          <span className="pill bg-teal-50 text-teal-700">
            <Sparkles size={14} /> Workspace guide
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close workspace tour"
            onClick={() => ref.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <div className="tour-progress" aria-label={`Step ${index + 1} of ${tourSteps.length}`}>
          {tourSteps.map((item, i) => (
            <span key={item.title} className={i <= index ? "is-active" : ""} />
          ))}
        </div>
        <div className="tour-illustration">
          <step.icon size={38} strokeWidth={1.5} />
        </div>
        <p className="small-section mt-5">
          Step {index + 1} of {tourSteps.length}
        </p>
        <h2 className="heading text-2xl mt-2">{step.title}</h2>
        <p className="muted text-sm leading-relaxed mt-3">{step.description}</p>
        {step.href && (
          <Link
            href={step.href}
            onClick={() => ref.current?.close()}
            className="btn btn-secondary mt-4"
          >
            {step.action} <ArrowRight size={14} />
          </Link>
        )}
        <div className="flex items-center justify-between gap-2 mt-6">
          <button
            className="btn btn-secondary"
            disabled={index === 0}
            onClick={() => setIndex((i) => i - 1)}
          >
            <ArrowLeft size={15} /> Back
          </button>
          <button
            className="btn btn-primary"
            onClick={() =>
              index === tourSteps.length - 1 ? ref.current?.close() : setIndex((i) => i + 1)
            }
          >
            {index === tourSteps.length - 1 ? "Finish" : "Next"} <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </dialog>
  );
}
