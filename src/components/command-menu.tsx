"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, CirclePlus } from "lucide-react";
import { visibleNavigation } from "./workspace-navigation";
import type { WorkspaceRole } from "@/lib/permissions";
export default function CommandMenu({ role }: { role: WorkspaceRole }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const actions = [
    { label: "Create lead", to: "/leads/new", icon: CirclePlus },
    ...visibleNavigation(role),
  ];
  const filtered = actions.filter((x) => x.label.toLowerCase().includes(query.toLowerCase()));
  function open() {
    setQuery("");
    ref.current?.showModal();
  }
  function navigate(to: string) {
    ref.current?.close();
    router.push(to);
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (ref.current?.open) ref.current.close();
        else {
          setQuery("");
          ref.current?.showModal();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <button
        className="command-trigger"
        type="button"
        onClick={open}
        aria-label="Open command menu"
      >
        <Search size={17} />
        <span className="hidden md:inline">Search actions</span>
        <kbd className="hidden md:inline">Ctrl K</kbd>
      </button>
      <dialog
        ref={ref}
        className="glass-dialog command-dialog"
        aria-label="Command menu"
        onClick={(e) => {
          if (e.target === e.currentTarget) ref.current?.close();
        }}
      >
        <form
          className="flex gap-3 items-center border-b border-slate-200 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (filtered[0]) navigate(filtered[0].to);
          }}
        >
          <Search size={20} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 min-w-0 bg-transparent outline-none text-sm"
            aria-label="Search commands"
            placeholder="Jump to a page or action…"
          />
          <button
            type="button"
            className="btn btn-secondary text-xs"
            onClick={() => ref.current?.close()}
          >
            Esc
          </button>
        </form>
        <div className="max-h-[55vh] overflow-y-auto p-2">
          {filtered.length ? (
            filtered.map((action) => (
              <button
                key={action.to}
                type="button"
                onClick={(event) => {
                  event.currentTarget.closest("dialog")?.close();
                  router.push(action.to);
                }}
                className="command-option"
              >
                <action.icon size={17} />
                {action.label}
              </button>
            ))
          ) : (
            <p className="p-6 text-center muted text-sm">No matching actions</p>
          )}
        </div>
      </dialog>
    </>
  );
}
