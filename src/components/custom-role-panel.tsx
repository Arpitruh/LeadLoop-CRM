"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { delegatedCapabilities, type DelegatedCapability } from "@/lib/permissions";
export type RoleView = {
  id: string;
  name: string;
  capabilities: string[];
  _count: { members: number };
};
const labels: Record<DelegatedCapability, string> = {
  readAll: "Access and update all leads and tasks",
  assign: "Assign leads and tasks",
  archive: "Archive leads",
  editContacts: "Edit contacts",
  importExport: "Import and export leads",
  configure: "Configure workspace and pipelines",
  manageAutomation: "Manage workflow automations",
  manageRevenue: "Manage sales and revenue",
};
export default function CustomRolePanel({ roles, demo }: { roles: RoleView[]; demo: boolean }) {
  const router = useRouter(),
    [id, setId] = useState<string | null>(null),
    [name, setName] = useState(""),
    [caps, setCaps] = useState<DelegatedCapability[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  function reset() {
    setId(null);
    setName("");
    setCaps([]);
  }
  async function save(method: "POST" | "PATCH" | "DELETE", body: object) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/v1/team/roles", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error?.message ?? "Unable to save role");
      reset();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save role");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card p-5 sm:p-6 space-y-4">
      <div>
        <h2 className="heading text-lg">Custom roles</h2>
        <p className="muted text-sm mt-1">
          Create named permissions for existing teammates. Team administration and billing always
          remain owner-only. All delegated privileges require workspace-wide lead access.
        </p>
      </div>
      <div className="space-y-2">
        {roles.map((r) => (
          <div
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-2 border rounded-lg p-3"
          >
            <div>
              <p className="font-semibold">{r.name}</p>
              <p className="muted text-xs">
                {r.capabilities.length} permissions · {r._count.members} members
              </p>
            </div>
            <div className="flex gap-2">
              <button
                className="btn btn-secondary"
                disabled={demo || busy}
                onClick={() => {
                  setId(r.id);
                  setName(r.name);
                  setCaps(delegatedCapabilities.filter((c) => r.capabilities.includes(c)));
                }}
              >
                Edit
              </button>
              <button
                className="btn btn-danger"
                disabled={demo || busy || r._count.members > 0}
                onClick={() => {
                  if (window.confirm("Delete this unused role?")) void save("DELETE", { id: r.id });
                }}
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
      <form
        className="space-y-3 border-t pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save(id ? "PATCH" : "POST", { id, name, capabilities: caps });
        }}
      >
        <label htmlFor="custom-role-name" className="label">
          {id ? "Edit role" : "New role name"}
        </label>
        <input
          id="custom-role-name"
          className="field"
          required
          minLength={2}
          maxLength={60}
          value={name}
          disabled={demo || busy}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Sales operations"
        />
        <fieldset className="grid sm:grid-cols-2 gap-3" disabled={demo || busy}>
          <legend className="label mb-2">Capabilities</legend>
          {delegatedCapabilities.map((cap) => (
            <label key={cap} className="flex gap-2 items-center text-sm">
              <input
                type="checkbox"
                checked={caps.includes(cap)}
                disabled={cap !== "readAll" && !caps.includes("readAll")}
                onChange={(e) =>
                  setCaps((old) =>
                    e.target.checked
                      ? [...old, cap]
                      : cap === "readAll"
                        ? []
                        : old.filter((c) => c !== cap),
                  )
                }
              />
              {labels[cap]}
            </label>
          ))}
        </fieldset>
        {error && (
          <p role="alert" className="text-rose-700 text-sm">
            {error}
          </p>
        )}
        <div className="flex gap-3">
          <button disabled={demo || busy} className="btn btn-primary">
            {busy ? "Saving…" : id ? "Save role" : "Create role"}
          </button>
          {id && (
            <button type="button" className="btn btn-secondary" onClick={reset}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
