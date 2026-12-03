"use client";

import { ChevronLeft, ChevronRight, MoveHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode, type UIEventHandler } from "react";

type Edges = { left: boolean; right: boolean; vertical: boolean };
const initial: Edges = { left: false, right: false, vertical: false };

/** Native scroll area with optional, labelled horizontal navigation. Scroll events
 * update only edge state, not position, so long tables do not rerender per pixel. */
export default function ScrollRegion({
  label,
  children,
  className = "",
  viewportClassName = "",
  variant = "table",
  onViewportScroll,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  viewportClassName?: string;
  variant?: "table" | "board";
  onViewportScroll?: UIEventHandler<HTMLDivElement>;
}) {
  const id = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState(initial);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    let frame = 0;
    function measure() {
      if (!el) return;
      const max = el.scrollWidth - el.clientWidth;
      const next = {
        left: el.scrollLeft > 1,
        right: max - el.scrollLeft > 1,
        vertical: el.scrollHeight - el.clientHeight > 1,
      };
      setEdges((old) =>
        old.left === next.left && old.right === next.right && old.vertical === next.vertical
          ? old
          : next,
      );
    }
    function schedule() {
      if (!frame) {
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          measure();
        });
      }
    }
    const observer = new ResizeObserver(schedule);
    const observe = () => {
      observer.disconnect();
      observer.observe(el);
      for (const child of Array.from(el.children)) observer.observe(child);
      schedule();
    };
    const mutations = new MutationObserver(observe);
    mutations.observe(el, { childList: true });
    observe();
    el.addEventListener("scroll", schedule, { passive: true });
    return () => {
      observer.disconnect();
      mutations.disconnect();
      el.removeEventListener("scroll", schedule);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  const horizontal = edges.left || edges.right;
  function move(direction: -1 | 1) {
    const el = viewport.current;
    if (!el) return;
    el.scrollBy({
      left: direction * Math.max(160, Math.floor(el.clientWidth * 0.75)),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }

  return (
    <div className={`scroll-region scroll-region-${variant} ${className}`}>
      {horizontal && (
        <div className="scroll-region-toolbar">
          <span className="scroll-region-hint">
            <MoveHorizontal size={14} aria-hidden="true" /> Scroll across
          </span>
          <div className="scroll-region-controls">
            <button
              type="button"
              className="icon-btn scroll-region-button"
              aria-label={`Scroll ${label} left`}
              aria-controls={id}
              title="Scroll left"
              disabled={!edges.left}
              onClick={() => move(-1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="icon-btn scroll-region-button"
              aria-label={`Scroll ${label} right`}
              aria-controls={id}
              title="Scroll right"
              disabled={!edges.right}
              onClick={() => move(1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
      <div className="scroll-region-frame" data-left={edges.left} data-right={edges.right}>
        <div
          id={id}
          ref={viewport}
          role="region"
          aria-label={label}
          tabIndex={horizontal || edges.vertical ? 0 : undefined}
          className={`scroll-region-viewport ${viewportClassName}`}
          onScroll={onViewportScroll}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
