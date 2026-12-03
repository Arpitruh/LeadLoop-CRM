"use client";
import { GlassSelect } from "@/components/glass-select";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2 } from "lucide-react";
export default function OnboardingForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [currencyCode, setCurrency] = useState("INR");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/v1/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, slug, timezone, currencyCode }),
      });
      const x = await r.json();
      if (!r.ok) throw new Error(x.error?.message || "Unable to create workspace");
      router.push("/dashboard");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-grid min-h-screen flex items-center justify-center p-5">
      <div className="card w-full max-w-lg p-7 md:p-10">
        <div className="flex items-center gap-2 text-teal-700 font-bold text-xl mb-9">
          ✦ LeadLoop.
        </div>
        <div className="h-12 w-12 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
          <Building2 size={24} />
        </div>
        <h1 className="heading text-3xl mt-5">Set up your workspace</h1>
        <p className="text-sm muted mt-2 mb-7">
          This is where your leads, teammates, and forms will live.
        </p>
        <form onSubmit={submit} className="space-y-5">
          <div>
            <label className="label" htmlFor="business">
              Business name
            </label>
            <input
              className="field"
              id="business"
              required
              placeholder="e.g. Sister's Magical Spoon"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setSlug(
                  e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "-")
                    .replace(/^-|-$/g, ""),
                );
              }}
            />
          </div>
          <div>
            <label className="label" htmlFor="slug">
              Workspace slug
            </label>
            <input
              className="field"
              id="slug"
              minLength={3}
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="tz">
                Timezone
              </label>
              <GlassSelect
                className="field"
                id="tz"
                value={timezone}
                onValueChange={(nextValue) => setTimezone(nextValue)}
              >
                <option value="Asia/Kolkata">Asia/Kolkata</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">New York</option>
                <option value="Europe/London">London</option>
              </GlassSelect>
            </div>
            <div>
              <label className="label" htmlFor="currency">
                Currency
              </label>
              <GlassSelect
                className="field"
                id="currency"
                value={currencyCode}
                onValueChange={(nextValue) => setCurrency(nextValue)}
              >
                <option>INR</option>
                <option>USD</option>
                <option>GBP</option>
                <option>EUR</option>
              </GlassSelect>
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-rose-600">
              {error}
            </p>
          )}
          <button className="btn btn-primary w-full py-3" disabled={busy}>
            {busy ? "Creating…" : "Create workspace"}
            <ArrowRight size={17} />
          </button>
        </form>
      </div>
    </main>
  );
}
