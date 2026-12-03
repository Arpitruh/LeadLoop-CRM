"use client";
import { GlassSelect } from "@/components/glass-select";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatMoney } from "@/components/ui";
export default function RevenuePanel({
  products,
  documents,
  leads,
  currency,
  demo,
}: {
  products: { id: string; name: string; unitPriceMinor: number }[];
  documents: {
    id: string;
    number: string;
    kind: string;
    state: string;
    totalMinor: number;
    paidMinor: number;
    currencyCode: string;
  }[];
  leads: { id: string; title: string }[];
  currency: string;
  demo: boolean;
}) {
  const router = useRouter(),
    [name, setName] = useState(""),
    [price, setPrice] = useState(""),
    [leadId, setLead] = useState(""),
    [kind, setKind] = useState("QUOTE"),
    [items, setItems] = useState<{ productId: string; quantity: number }[]>([
      { productId: "", quantity: 1 },
    ]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save(body: unknown) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/v1/revenue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      if (!r.ok) throw Error(j.error?.message || "Unable to save");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setBusy(false);
    }
  }
  const total = items.reduce(
    (sum, i) =>
      sum + (products.find((p) => p.id === i.productId)?.unitPriceMinor ?? 0) * i.quantity,
    0,
  );
  return (
    <div className="space-y-5">
      <div className="grid md:grid-cols-3 gap-4">
        {["ISSUED", "PARTIAL", "PAID"].map((s) => (
          <div key={s} className="card p-5">
            <p className="muted text-xs">{s} invoices</p>
            <p className="heading text-xl mt-2">
              {documents.filter((d) => d.kind === "INVOICE" && d.state === s).length}
            </p>
          </div>
        ))}
      </div>
      <section className="card p-5">
        <h2 className="heading text-lg">Product catalogue</h2>
        <form
          className="grid sm:grid-cols-3 gap-3 mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save({ kind: "product", name, unitPriceMinor: Math.round(Number(price) * 100) });
          }}
        >
          <label className="text-sm font-bold">
            Product / service
            <input
              className="field"
              value={name}
              required
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="text-sm font-bold">
            Unit price ({currency})
            <input
              className="field"
              type="number"
              min="0"
              step="0.01"
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <button disabled={busy || demo} className="btn btn-primary self-end">
            Add product
          </button>
        </form>
        <div className="mt-4 space-y-2">
          {products.map((p) => (
            <div key={p.id} className="flex justify-between border-b py-2 text-sm">
              <span>{p.name}</span>
              <strong>{formatMoney(p.unitPriceMinor, currency)}</strong>
            </div>
          ))}
        </div>
      </section>
      <section className="card p-5">
        <h2 className="heading text-lg">Create quote or invoice</h2>
        <form
          className="space-y-3 mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save({ kind: "document", type: kind, leadId, items });
          }}
        >
          <label className="label">
            Opportunity
            <GlassSelect
              className="field"
              required
              value={leadId}
              onValueChange={(nextValue) => setLead(nextValue)}
            >
              <option value="">Select lead</option>
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </GlassSelect>
          </label>
          <label className="label">
            Document type
            <GlassSelect
              className="field"
              value={kind}
              onValueChange={(nextValue) => setKind(nextValue)}
            >
              <option>QUOTE</option>
              <option>INVOICE</option>
            </GlassSelect>
          </label>
          {items.map((i, n) => (
            <div className="flex flex-wrap gap-2" key={n}>
              <GlassSelect
                aria-label="Product"
                className="field flex-1"
                required
                value={i.productId}
                onValueChange={(nextValue) =>
                  setItems((xs) => xs.map((x, k) => (n === k ? { ...x, productId: nextValue } : x)))
                }
              >
                <option value="">Select product</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </GlassSelect>
              <input
                aria-label="Quantity"
                className="field max-w-28"
                type="number"
                min="1"
                max="10000"
                required
                value={i.quantity}
                onChange={(e) =>
                  setItems((xs) =>
                    xs.map((x, k) => (n === k ? { ...x, quantity: Number(e.target.value) } : x)),
                  )
                }
              />
              {items.length > 1 && (
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => setItems((xs) => xs.filter((_, k) => k !== n))}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          <p className="font-bold">Estimated total: {formatMoney(total, currency)}</p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={items.length >= 30}
              onClick={() => setItems((xs) => [...xs, { productId: "", quantity: 1 }])}
            >
              Add line
            </button>
            <button className="btn btn-primary" disabled={busy || demo}>
              Create document
            </button>
          </div>
        </form>
      </section>
      <section className="card p-5">
        <h2 className="heading text-lg">Sales documents</h2>
        {!documents.length && <p className="muted text-sm mt-3">No documents yet.</p>}
        {documents.map((d) => (
          <div className="py-4 border-b flex justify-between flex-wrap gap-3" key={d.id}>
            <div>
              <Link className="font-bold text-teal-700" href={`/revenue/${d.id}`}>
                {d.number}
              </Link>
              <p className="muted text-xs">
                {d.state} · {formatMoney(d.totalMinor, d.currencyCode)} · paid{" "}
                {formatMoney(d.paidMinor, d.currencyCode)}
              </p>
            </div>
            <div className="flex gap-2 flex-wrap">
              {d.state === "DRAFT" && (
                <button
                  className="btn btn-secondary"
                  disabled={busy || demo}
                  onClick={() => void save({ kind: "issue", id: d.id })}
                >
                  Issue
                </button>
              )}
              {d.kind === "QUOTE" && d.state === "ISSUED" && (
                <button
                  className="btn btn-secondary"
                  disabled={busy || demo}
                  onClick={() => void save({ kind: "convert", id: d.id })}
                >
                  Convert to invoice
                </button>
              )}
              {d.kind === "INVOICE" && ["ISSUED", "PARTIAL"].includes(d.state) && (
                <button
                  className="btn btn-secondary"
                  disabled={busy || demo}
                  onClick={() => {
                    const amount = window.prompt("Amount received");
                    if (amount === null || !Number.isFinite(Number(amount)) || Number(amount) <= 0)
                      return;
                    const reference = window.prompt("Unique payment reference");
                    if (reference)
                      void save({
                        kind: "payment",
                        id: d.id,
                        amountMinor: Math.round(Number(amount) * 100),
                        reference,
                      });
                  }}
                >
                  Record payment
                </button>
              )}
            </div>
          </div>
        ))}
      </section>
      {error && (
        <p role="alert" className="text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
