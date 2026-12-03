"use client";
import { GlassSelect } from "@/components/glass-select";
import { hasCapability, type WorkspaceRole } from "@/lib/permissions";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Save, ExternalLink } from "lucide-react";
import Link from "next/link";
export default function SettingsForm({
  business,
  role,
}: {
  business: {
    name: string;
    slug: string;
    timezone: string;
    currencyCode: string;
    forms: { publicKey: string; name: string; enabled: boolean }[];
  };
  role: WorkspaceRole;
}) {
  const router = useRouter();
  const [name, setName] = useState(business.name),
    [timezone, setTimezone] = useState(business.timezone),
    [currency, setCurrency] = useState(business.currencyCode),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const form = business.forms[0];
  const link = form
    ? `${typeof window !== "undefined" ? window.location.origin : process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/f/${form.publicKey}`
    : "";
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/v1/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, timezone, currencyCode: currency }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error?.message || "Save failed");
      setMessage("Workspace settings updated.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="max-w-3xl space-y-5">
      <section className="card p-4 sm:p-6 md:p-8">
        <h2 className="heading text-lg mb-2">Business details</h2>
        <p className="muted text-xs mb-6">These settings apply to your current workspace.</p>
        <form onSubmit={save} className="space-y-5">
          <div>
            <label className="label" htmlFor="bname">
              Business name
            </label>
            <input
              id="bname"
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!hasCapability(role, "configure")}
            />
          </div>
          <div>
            <label className="label">Workspace URL</label>
            <div className="field bg-slate-50 text-slate-500 break-all">{business.slug}</div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="tz">
                Business timezone
              </label>
              <GlassSelect
                className="field"
                id="tz"
                value={timezone}
                onValueChange={(nextValue) => setTimezone(nextValue)}
                disabled={!hasCapability(role, "configure")}
              >
                <option value="Asia/Kolkata">Asia/Kolkata</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New_York</option>
                <option value="Europe/London">Europe/London</option>
              </GlassSelect>
            </div>
            <div>
              <label className="label" htmlFor="cc">
                Currency
              </label>
              <GlassSelect
                className="field"
                id="cc"
                value={currency}
                onValueChange={(nextValue) => setCurrency(nextValue)}
                disabled={!hasCapability(role, "configure")}
              >
                <option>INR</option>
                <option>USD</option>
                <option>GBP</option>
                <option>EUR</option>
              </GlassSelect>
            </div>
          </div>
          {hasCapability(role, "configure") && (
            <button disabled={busy} className="btn btn-primary">
              <Save size={16} />
              {busy ? "Saving…" : "Save changes"}
            </button>
          )}
          {error && (
            <p role="alert" className="text-sm text-rose-700">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="text-sm text-teal-700">
              {message}
            </p>
          )}
        </form>
      </section>
      <section className="card p-4 sm:p-6 md:p-8">
        <h2 className="heading text-lg mb-2">Public enquiry form</h2>
        <p className="muted text-xs mb-5">
          Share this link on your website or social bio. New enquiries will appear in this
          workspace.
        </p>
        {form ? (
          <div className="space-y-3">
            <p className="small-section">Form link</p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm break-all">
              {link}
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(link);
                  setMessage("Link copied to clipboard.");
                }}
                className="btn btn-secondary"
              >
                <Copy size={15} /> Copy link
              </button>
              <Link target="_blank" href={`/f/${form.publicKey}`} className="btn btn-secondary">
                <ExternalLink size={15} /> Preview form
              </Link>
            </div>
          </div>
        ) : (
          <p className="text-sm muted">No public form is configured.</p>
        )}
      </section>
      <section className="card p-6">
        <h2 className="heading text-lg mb-2">Sister&apos;s Magical Spoon</h2>
        <p className="text-sm muted">
          Server-to-server integration is available at{" "}
          <code className="text-teal-700 break-all">
            /api/v1/integrations/sisters-magical-spoon
          </code>
          . Configure the credentials securely in both server environments; see docs/INTEGRATION.md.
          No client-side API secrets.
        </p>
      </section>
    </div>
  );
}
