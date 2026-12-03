"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
export default function InviteAccept({ token }: { token: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function accept() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/v1/team/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const x = await r.json();
      if (!r.ok) throw new Error(x.error?.message || "Could not accept invitation");
      await fetch("/api/v1/workspace/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: x.data.businessId }),
      });
      router.push("/dashboard");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-grid min-h-screen flex items-center justify-center p-5">
      <div className="card max-w-md p-8 text-center">
        <h1 className="heading text-3xl">You&apos;re invited</h1>
        <p className="muted text-sm mt-3">
          Accept the invitation using your verified account with the email address the invitation
          was sent to.
        </p>
        <button className="btn btn-primary w-full mt-8" onClick={accept} disabled={busy}>
          {busy ? "Joining…" : "Accept invitation"}
        </button>
        {error && <p className="text-rose-700 text-sm mt-4">{error}</p>}
        <p className="text-sm muted mt-6">
          Not signed in?{" "}
          <Link className="text-teal-700 font-bold" href={`/login?next=/invite/${token}`}>
            Log in
          </Link>{" "}
          or{" "}
          <Link className="text-teal-700 font-bold" href="/signup">
            sign up
          </Link>
        </p>
      </div>
    </div>
  );
}
