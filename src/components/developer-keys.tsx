"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function DeveloperKeys({
  keys,
  demo,
}: {
  keys: { id: string; name: string; prefix: string; expiresAt: string; revokedAt: string | null }[];
  demo: boolean;
}) {
  const router = useRouter(),
    [name, setName] = useState(""),
    [days, setDays] = useState(90),
    [token, setToken] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function call(data: unknown) {
    setBusy(true);
    setError("");
    setToken("");
    try {
      const r = await fetch("/api/v1/developer/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const j = await r.json();
      if (!r.ok) throw Error(j.error?.message || "Unable to manage key");
      if (j.data.token) setToken(j.data.token);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to manage key");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card p-5 mt-5">
      <h2 className="heading text-lg">Developer API keys</h2>
      <p className="text-xs muted mt-2">
        Read-only, workspace-scoped opportunity access. Tokens are shown once and stored as hashes.
        Contact phone numbers and emails are excluded.
      </p>
      <form
        className="grid sm:grid-cols-3 gap-3 mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void call({ kind: "create", name, days });
        }}
      >
        <label className="text-sm font-bold">
          Key name
          <input
            className="field"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="text-sm font-bold">
          Expires in days
          <input
            type="number"
            min="1"
            max="365"
            className="field"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          />
        </label>
        <button className="btn btn-primary self-end" disabled={busy || demo}>
          Create API key
        </button>
      </form>
      {token && (
        <div className="bg-amber-50 rounded-xl p-4 mt-4">
          <p className="text-xs font-bold">Copy now; this secret will not be shown again.</p>
          <code className="break-all text-sm">{token}</code>
          <button
            className="btn btn-secondary mt-2"
            onClick={() => navigator.clipboard.writeText(token)}
          >
            Copy key
          </button>
        </div>
      )}
      {keys.map((k) => (
        <div key={k.id} className="flex justify-between gap-3 border-b py-3">
          <div>
            <p className="font-bold text-sm">{k.name}</p>
            <p className="muted text-xs">
              {k.prefix}… ·{" "}
              {k.revokedAt ? "Revoked" : "Expires " + new Date(k.expiresAt).toLocaleDateString()}
            </p>
          </div>
          {!k.revokedAt && (
            <button
              className="btn btn-secondary"
              disabled={busy || demo}
              onClick={() => {
                if (window.confirm("Revoke this key?")) void call({ kind: "revoke", id: k.id });
              }}
            >
              Revoke
            </button>
          )}
        </div>
      ))}
      <p className="text-xs muted mt-4">
        GET /api/developer/v1/leads · Authorization: Bearer &lt;key&gt;
      </p>
      {error && (
        <p role="alert" className="text-rose-700 mt-3">
          {error}
        </p>
      )}
    </section>
  );
}
