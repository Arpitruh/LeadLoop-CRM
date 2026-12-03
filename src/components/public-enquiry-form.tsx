"use client";
import { useState } from "react";
import { CheckCircle2, Send } from "lucide-react";
export default function PublicEnquiryForm({ formKey }: { formKey: string }) {
  const [submissionId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [interest, setInterest] = useState("");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v1/public/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicKey: formKey,
          name,
          phone,
          email,
          interest,
          message,
          consent,
          externalSubmissionId: submissionId,
          website: (document.getElementById("website") as HTMLInputElement)?.value || "",
        }),
      });
      const x = await res.json();
      if (!res.ok) throw new Error(x.error?.message || "Could not send enquiry");
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }
  if (done)
    return (
      <div className="card p-10 text-center">
        <CheckCircle2 size={48} className="text-teal-700 mx-auto" />
        <h2 className="heading text-2xl mt-5">Enquiry received</h2>
        <p className="muted mt-2 text-sm">
          Thanks for reaching out. The team will review your message.
        </p>
      </div>
    );
  return (
    <form className="card p-7 md:p-10 space-y-5" onSubmit={submit}>
      <div>
        <label className="label" htmlFor="name">
          Your name
        </label>
        <input
          id="name"
          className="field"
          required
          minLength={2}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Full name"
        />
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className="label" htmlFor="phone">
            Phone number
          </label>
          <input
            id="phone"
            className="field"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
          />
        </div>
        <div>
          <label className="label" htmlFor="email">
            Email address
          </label>
          <input
            id="email"
            className="field"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="interest">
          What can we help you with?
        </label>
        <input
          id="interest"
          className="field"
          required
          minLength={2}
          value={interest}
          onChange={(e) => setInterest(e.target.value)}
          placeholder="e.g. Meal subscription for 20 employees"
        />
      </div>
      <div>
        <label className="label" htmlFor="message">
          Anything else? (optional)
        </label>
        <textarea
          id="message"
          className="field"
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </div>
      <div className="absolute left-[-9999px]" aria-hidden="true">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <label className="flex gap-3 items-start text-xs text-slate-600">
        <input
          type="checkbox"
          required
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 accent-teal-700"
        />
        I agree to be contacted about my enquiry.
      </label>
      {error && (
        <p className="text-rose-700 text-sm" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-primary w-full py-3" disabled={loading || !consent}>
        {loading ? "Sending…" : "Send enquiry"}
        <Send size={16} />
      </button>
      <p className="text-xs text-center muted">Powered by LeadLoop CRM</p>
    </form>
  );
}
