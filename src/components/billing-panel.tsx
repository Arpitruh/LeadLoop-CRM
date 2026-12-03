"use client";
import { useState } from "react";
export default function BillingPanel({
  plan,
  state,
  period,
  configured,
  hasCustomer,
}: {
  plan: string;
  state: string;
  period: string | null;
  configured: boolean;
  hasCustomer: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function go(kind: string) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/v1/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind }),
      });
      const j = await r.json();
      if (!r.ok) throw Error(j.error?.message || "Billing unavailable");
      const url = new URL(j.data.url);
      if (url.protocol !== "https:") throw Error("Invalid billing redirect");
      window.location.assign(url.href);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Billing unavailable");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <section className="card p-6">
        <p className="muted text-sm">Current subscription</p>
        <p className="heading text-3xl mt-3">{plan}</p>
        <p className="text-sm mt-2">
          {state}
          {period ? " · renews / ends " + new Date(period).toLocaleDateString() : ""}
        </p>
        <p className="muted text-xs mt-4">
          Manage checkout and invoices in the secure payment provider portal. Payment is never
          collected in LeadLoop directly.
        </p>
        <div className="flex gap-3 flex-wrap mt-4">
          {!["ACTIVE", "TRIALING"].includes(state) || plan === "FREE" ? (
            <button
              className="btn btn-primary"
              disabled={busy || !configured}
              onClick={() => void go("checkout")}
            >
              Upgrade to Pro
            </button>
          ) : null}
          {hasCustomer && (
            <button
              className="btn btn-secondary"
              disabled={busy || !configured}
              onClick={() => void go("portal")}
            >
              Manage subscription
            </button>
          )}
        </div>
        {!configured && (
          <p className="text-xs muted mt-3">
            Billing is disabled until the provider and price are configured.
          </p>
        )}
        {error && (
          <p role="alert" className="text-rose-700 mt-3">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
