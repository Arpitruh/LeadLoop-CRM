"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, GripVertical, X, ChevronLeft, ChevronRight } from "lucide-react";
export type ViewFilters = Record<string, string>;
export type SavedView = { id: string; name: string; filters: ViewFilters };
export default function SavedViews({
  initial,
  filters,
}: {
  initial: SavedView[];
  filters: ViewFilters;
}) {
  const [views, setViews] = useState(initial),
    [name, setName] = useState(""),
    [adding, setAdding] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const router = useRouter();
  async function save(next: SavedView[]) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/saved-views", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next.map(({ name, filters }) => ({ name, filters }))),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error?.message ?? "Couldn't save views");
      setViews(json.data);
      setAdding(false);
      setName("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save views");
    } finally {
      setBusy(false);
    }
  }
  function move(from: number, to: number) {
    if (from === to || from < 0 || from >= views.length || to < 0 || to >= views.length || busy)
      return;
    const next = [...views];
    next.splice(to, 0, next.splice(from, 1)[0]);
    void save(next);
  }
  return (
    <div className="glass-surface card mb-4 p-2" aria-label="Saved views">
      <div className="flex items-center gap-2 flex-wrap">
        <Link href="/leads" className="btn btn-secondary">
          All leads
        </Link>
        {views.map((view, i) => (
          <div
            key={view.id}
            draggable={!busy}
            onDragStart={(e) => e.dataTransfer.setData("text/plain", String(i))}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const raw = e.dataTransfer.getData("text/plain");
              if (/^\d+$/.test(raw)) move(Number(raw), i);
            }}
            className="saved-view"
          >
            <GripVertical size={14} className="muted cursor-grab" />
            <Link href={`/leads?${new URLSearchParams(view.filters)}`} className="font-medium">
              {view.name}
            </Link>
            <button
              disabled={busy || i === 0}
              aria-label={`Move ${view.name} left`}
              onClick={() => move(i, i - 1)}
            >
              <ChevronLeft size={13} />
            </button>
            <button
              disabled={busy || i === views.length - 1}
              aria-label={`Move ${view.name} right`}
              onClick={() => move(i, i + 1)}
            >
              <ChevronRight size={13} />
            </button>
            <button
              disabled={busy}
              aria-label={`Remove ${view.name}`}
              onClick={() => void save(views.filter((v) => v.id !== view.id))}
            >
              <X size={13} />
            </button>
          </div>
        ))}
        {adding ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) void save([...views, { id: "new", name: name.trim(), filters }]);
            }}
            className="flex gap-2"
          >
            <input
              autoFocus
              aria-label="View name"
              className="field"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="btn btn-primary" disabled={busy || !name.trim()}>
              Save
            </button>
            <button className="btn btn-secondary" type="button" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </form>
        ) : (
          <button
            className="btn btn-secondary"
            disabled={busy || views.length >= 20}
            onClick={() => setAdding(true)}
          >
            <Plus size={15} /> Save current view
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-rose-700 p-2">
          {error}
        </p>
      )}
    </div>
  );
}
