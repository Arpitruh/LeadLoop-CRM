"use client";
import { useRef } from "react";
import { Columns3, Pin, PinOff, RotateCcw, X } from "lucide-react";
import { leadColumns, normalizeColumns, type ColumnLayout } from "@/lib/lead-column-layout";

export default function LeadColumnControls({
  layout,
  update,
}: {
  layout: ColumnLayout;
  update: (next: ColumnLayout | ((old: ColumnLayout) => ColumnLayout)) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className="btn btn-secondary"
        type="button"
        onClick={() => dialog.current?.showModal()}
      >
        <Columns3 size={15} /> Customize columns
      </button>
      <dialog
        ref={dialog}
        className="glass-dialog lead-column-dialog"
        aria-label="Customize lead columns"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-4">
          <div>
            <h2 className="heading text-lg">Table layout</h2>
            <p className="muted text-xs mt-1">
              Show, hide or pin up to two columns. Drag header dividers to resize.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close column settings"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-3 space-y-1">
          {leadColumns.map((column) => {
            const visible = !layout.hidden.includes(column.id),
              pinned = layout.pinned.includes(column.id);
            return (
              <div key={column.id} className="column-setting-row">
                <label className="flex gap-2 items-center min-w-0 font-semibold">
                  <input
                    type="checkbox"
                    checked={visible}
                    disabled={column.required}
                    aria-label={`Show ${column.label} column`}
                    onChange={() =>
                      update((old) => ({
                        ...old,
                        hidden: visible
                          ? [...old.hidden, column.id]
                          : old.hidden.filter((id) => id !== column.id),
                        pinned: visible ? old.pinned.filter((id) => id !== column.id) : old.pinned,
                      }))
                    }
                  />
                  {column.label}
                </label>
                <button
                  className={`icon-btn ${pinned ? "column-pin-active" : ""}`}
                  type="button"
                  aria-label={`${pinned ? "Unpin" : "Pin"} ${column.label} column`}
                  title={pinned ? "Unpin column" : "Pin column"}
                  aria-pressed={pinned}
                  disabled={
                    !visible || column.id === "record" || (!pinned && layout.pinned.length >= 2)
                  }
                  onClick={() =>
                    update((old) => ({
                      ...old,
                      pinned: pinned
                        ? old.pinned.filter((id) => id !== column.id)
                        : [...old.pinned, column.id],
                    }))
                  }
                >
                  {pinned ? <PinOff size={16} /> : <Pin size={16} />}
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex justify-between gap-2 border-t border-slate-200 p-4">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => update(normalizeColumns(undefined))}
          >
            <RotateCcw size={15} /> Reset layout
          </button>
          <button type="button" className="btn btn-primary" onClick={() => dialog.current?.close()}>
            Done
          </button>
        </div>
      </dialog>
    </>
  );
}
