"use client";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Eye, Copy, CheckSquare } from "lucide-react";

export default function LeadRowMenu({
  x,
  y,
  close,
  openRecord,
  preview,
  select,
  copy,
}: {
  x: number;
  y: number;
  close: () => void;
  openRecord: () => void;
  preview: () => void;
  select?: () => void;
  copy: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    root?.querySelector<HTMLButtonElement>("button")?.focus();
    function dismiss(e: PointerEvent) {
      if (!root?.contains(e.target as Node)) close();
    }
    function onResize() {
      close();
    }
    document.addEventListener("pointerdown", dismiss);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("resize", onResize);
    };
  }, [close]);
  const actions = [
    { label: "Preview record", icon: Eye, run: preview },
    { label: "Open record", icon: ArrowUpRight, run: openRecord },
    { label: "Copy opportunity title", icon: Copy, run: copy },
    ...(select ? [{ label: "Toggle row selection", icon: CheckSquare, run: select }] : []),
  ];
  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label="Lead actions"
      className="glass-dialog lead-row-menu"
      style={{
        left: Math.max(8, Math.min(x, window.innerWidth - 228)),
        top: Math.max(8, Math.min(y, window.innerHeight - 184)),
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const buttons = Array.from(ref.current?.querySelectorAll("button") ?? []);
          const index = buttons.findIndex((button) => button === document.activeElement);
          buttons[
            (index + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length
          ]?.focus();
        }
      }}
    >
      {actions.map((item) => (
        <button
          key={item.label}
          className="command-option"
          type="button"
          role="menuitem"
          onClick={item.run}
        >
          <item.icon size={15} />
          {item.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}
