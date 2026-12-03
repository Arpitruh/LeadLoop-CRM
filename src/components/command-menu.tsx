"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  CirclePlus,
  Building2,
  ContactRound,
  UserRound,
  MessageSquareText,
  Sparkles,
  ArrowUpRight,
  LoaderCircle,
  type LucideIcon,
} from "lucide-react";
import { visibleNavigation } from "./workspace-navigation";
import WorkspaceTour from "./workspace-tour";
import { useHydrated } from "@/lib/ui-preferences";
import type { WorkspaceRole } from "@/lib/permissions";
import { searchKinds, type SearchKind, type SearchResult } from "@/lib/workspace-search";

type Item = {
  id: string;
  label: string;
  detail?: string;
  group: string;
  icon: LucideIcon;
  to?: string;
  tour?: boolean;
};
const icons: Record<SearchKind, LucideIcon> = {
  lead: ContactRound,
  contact: UserRound,
  company: Building2,
  note: MessageSquareText,
};
type Result = { query: string; records: SearchResult[]; error?: string };

export default function CommandMenu({ role }: { role: WorkspaceRole }) {
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [index, setIndex] = useState(0);
  const [tour, setTour] = useState(false);
  const router = useRouter();
  const hydrated = useHydrated();
  const normalized = query.trim();
  const actions: Item[] = [
    { id: "create", label: "Create lead", to: "/leads/new", icon: CirclePlus, group: "Actions" },
    {
      id: "tour",
      label: "Workspace tour",
      detail: "Explore LeadLoop",
      tour: true,
      icon: Sparkles,
      group: "Actions",
    },
    ...visibleNavigation(role).map((item) => ({ ...item, id: item.to, group: "Actions" })),
  ].filter((item) => item.label.toLowerCase().includes(normalized.toLowerCase()));
  const validResult = result?.query === normalized ? result : null;
  const records: Item[] = (validResult?.records ?? []).map((record) => ({
    id: record.kind + ":" + record.id,
    label: record.label,
    detail: record.detail,
    group: searchKinds[record.kind],
    icon: icons[record.kind],
    to: record.href,
  }));
  const items = [...actions, ...records];
  const active = Math.max(0, Math.min(index, items.length - 1));
  const loading = opened && normalized.length >= 2 && !validResult;

  const open = useCallback(() => {
    setQuery("");
    setIndex(0);
    setResult(null);
    setOpened(true);
  }, []);
  useLayoutEffect(() => {
    if (opened) {
      if (!ref.current?.open) ref.current?.showModal();
      inputRef.current?.focus();
    }
  }, [opened]);
  function navigate(item: Item) {
    ref.current?.close();
    if (item.tour) setTour(true);
    else if (item.to) router.push(item.to);
  }
  function move(direction: number) {
    if (!items.length) return;
    const next = (active + direction + items.length) % items.length;
    setIndex(next);
    document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" });
  }
  useEffect(() => {
    if (!opened || normalized.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/v1/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: normalized }),
          cache: "no-store",
          signal: controller.signal,
        });
        const json = await response.json();
        if (!response.ok) throw new Error(json.error?.message ?? "Search is unavailable");
        if (!controller.signal.aborted) setResult({ query: normalized, records: json.data });
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({
            query: normalized,
            records: [],
            error: error instanceof Error ? error.message : "Search is unavailable",
          });
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [normalized, opened]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !e.altKey) {
        e.preventDefault();
        if (ref.current?.open) ref.current.close();
        else if (!document.querySelector("dialog[open]")) open();
        return;
      }
      // Do not hijack typing, select menus, or another modal.
      const target = e.target;
      if (
        e.defaultPrevented ||
        (target instanceof HTMLElement &&
          (target.closest("input,textarea,select,[contenteditable=true]") ||
            target.isContentEditable)) ||
        document.querySelector("dialog[open], .glass-menu[data-state=open]")
      )
        return;
      if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey) {
        if (e.code === "KeyN" || e.code === "KeyH") {
          e.preventDefault();
          router.push(e.code === "KeyN" ? "/leads/new" : "/dashboard");
        }
      }
      if (e.key === "?" && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setTour(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [router, open]);

  return (
    <>
      <button
        className="command-trigger"
        type="button"
        onClick={open}
        disabled={!hydrated}
        aria-label="Open command menu"
      >
        <Search size={17} />
        <span className="hidden md:inline">Search workspace</span>
        <kbd className="hidden md:inline">Ctrl K</kbd>
      </button>
      <dialog
        ref={ref}
        className="glass-dialog command-dialog"
        aria-label="Command menu"
        onClose={() => {
          setOpened(false);
          setResult(null);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) ref.current?.close();
        }}
      >
        {opened && (
          <>
            <form
              className="flex gap-3 items-center border-b border-slate-200 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (items[active]) navigate(items[active]);
              }}
            >
              <Search size={20} className="shrink-0 muted" />
              <input
                ref={inputRef}
                autoFocus
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={opened}
                aria-controls={listId}
                aria-activedescendant={items.length ? `${listId}-${active}` : undefined}
                value={query}
                maxLength={100}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    move(e.key === "ArrowDown" ? 1 : -1);
                  }
                  if (e.key === "Home" && e.ctrlKey) {
                    e.preventDefault();
                    setIndex(0);
                  }
                }}
                className="flex-1 min-w-0 bg-transparent outline-none text-sm"
                aria-label="Search commands"
                placeholder="Search records or jump to a page…"
              />
              <button
                type="button"
                className="btn btn-secondary text-xs"
                onClick={() => ref.current?.close()}
              >
                Esc
              </button>
            </form>
            <div
              className="command-results max-h-[55vh] overflow-y-auto p-2"
              role="listbox"
              id={listId}
              aria-label="Search results"
            >
              {Array.from(new Set(items.map((item) => item.group))).map((group) => (
                <div key={group} role="group" aria-label={group}>
                  <p className="command-group-label" aria-hidden="true">
                    {group}
                  </p>
                  {items.map((item, i) =>
                    item.group === group ? (
                      <button
                        type="button"
                        role="option"
                        aria-selected={active === i}
                        aria-label={item.detail ? `${item.label} · ${item.detail}` : item.label}
                        key={item.id}
                        id={`${listId}-${i}`}
                        tabIndex={-1}
                        className={`command-option ${active === i ? "is-active" : ""}`}
                        onMouseEnter={() => setIndex(i)}
                        onClick={() => navigate(item)}
                      >
                        <span className="command-result-icon">
                          <item.icon size={17} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{item.label}</span>
                          {item.detail && (
                            <span className="block truncate muted text-xs mt-0.5">
                              {item.detail}
                            </span>
                          )}
                        </span>
                        <ArrowUpRight size={14} className="shrink-0 muted" />
                      </button>
                    ) : null,
                  )}
                </div>
              ))}
              {!items.length && !loading && (
                <p className="p-6 text-center muted text-sm">No matching results</p>
              )}
            </div>
            {loading && (
              <p role="status" className="command-feedback">
                <LoaderCircle size={15} className="animate-spin" /> Searching workspace…
              </p>
            )}
            {validResult?.error && (
              <p role="alert" className="command-feedback text-rose-700">
                {validResult.error}
              </p>
            )}
            <div className="command-footer">
              <span>↑ ↓ Navigate</span>
              <span>Enter Open</span>
              <span>Alt Shift N New lead</span>
              <button
                type="button"
                className="auth-link"
                onClick={() => {
                  ref.current?.close();
                  setTour(true);
                }}
              >
                ? Tour
              </button>
            </div>
          </>
        )}
      </dialog>
      {tour && <WorkspaceTour close={() => setTour(false)} />}
    </>
  );
}
