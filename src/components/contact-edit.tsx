"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import CustomFields from "@/components/custom-fields";
import type { CustomValues, FieldView } from "@/lib/custom-crm";
import { Save } from "lucide-react";
export default function ContactEdit({
  contact,
  fields,
  initialValues,
}: {
  fields: FieldView[];
  initialValues: CustomValues;
  contact: {
    id: string;
    name: string;
    phoneE164: string | null;
    email: string | null;
    doNotContact: boolean;
  };
}) {
  const [name, setName] = useState(contact.name),
    [phone, setPhone] = useState(contact.phoneE164 || ""),
    [email, setEmail] = useState(contact.email || ""),
    [blocked, setBlocked] = useState(contact.doNotContact),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const router = useRouter();
  const [values, setValues] = useState(initialValues);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch(`/api/v1/contacts/${contact.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone, email, doNotContact: blocked, customValues: values }),
      });
      const x = await r.json();
      if (!r.ok) throw new Error(x.error?.message || "Unable to save contact");
      setMessage("Contact updated.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="card p-6">
      <summary className="font-bold cursor-pointer text-sm">Edit contact information</summary>
      <form onSubmit={submit} className="mt-5 space-y-3">
        <div>
          <label className="label" htmlFor="contact-name">
            Name
          </label>
          <input
            required
            id="contact-name"
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="contact-phone">
            Phone
          </label>
          <input
            id="contact-phone"
            className="field"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="contact-email">
            Email
          </label>
          <input
            id="contact-email"
            type="email"
            className="field"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <label className="flex text-xs items-center gap-2">
          <input type="checkbox" checked={blocked} onChange={(e) => setBlocked(e.target.checked)} />
          Do not contact (opt-out)
        </label>
        <CustomFields fields={fields} values={values} onChange={setValues} prefix="edit-contact" />
        {error && (
          <p className="text-rose-700 text-xs" role="alert">
            {error}
          </p>
        )}
        {message && <p className="text-teal-700 text-xs">{message}</p>}
        <button disabled={busy} className="btn btn-secondary">
          <Save size={15} /> Save contact
        </button>
      </form>
    </details>
  );
}
