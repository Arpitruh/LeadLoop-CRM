"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, X } from "lucide-react";
import { Avatar, StagePill, formatMoney, sourceName } from "./ui";
import RecordTimeline from "./record-timeline";
type RecordData = {
  id: string;
  title: string;
  stage: string;
  source: string;
  interest: string | null;
  valueMinor: number | null;
  contact: { name: string; email: string | null; phoneE164: string | null };
  notes: { id: string; body: string; type: string; createdAt: string }[];
  events: {
    id: string;
    action: string;
    fromValue: string | null;
    toValue: string | null;
    createdAt: string;
  }[];
  tasks: {
    id: string;
    title: string;
    status: string;
    createdAt: string;
    dueAt: string;
    completedAt?: string | null;
  }[];
};
export default function RecordPreview({
  id,
  close,
  currency,
  timezone,
}: {
  id: string;
  close: () => void;
  currency: string;
  timezone: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [record, setRecord] = useState<RecordData | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/v1/leads/${encodeURIComponent(id)}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const json = await response.json();
        if (!response.ok) throw new Error(json.error?.message ?? "Record unavailable");
        setRecord(json.data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [id]);
  return (
    <dialog
      ref={dialog}
      className="glass-dialog record-preview"
      aria-label="Lead details"
      onClose={close}
      onClick={(e) => {
        if (
          e.target === e.currentTarget &&
          e.clientX < e.currentTarget.getBoundingClientRect().left
        )
          close();
      }}
    >
      <header className="flex items-center justify-between p-4 border-b border-slate-200 glass-surface sticky top-0 z-10">
        <span className="font-semibold">Lead details</span>
        <div className="flex items-center gap-2">
          <Link className="btn btn-secondary" href={`/leads/${id}`}>
            Full record <ArrowUpRight size={15} />
          </Link>
          <button className="icon-btn" aria-label="Close details" onClick={close}>
            <X size={19} />
          </button>
        </div>
      </header>
      <div className="p-5 space-y-5">
        {error ? (
          <p role="alert" className="text-rose-700">
            {error}
          </p>
        ) : record ? (
          <>
            <div className="flex items-center gap-3">
              <Avatar name={record.contact.name} />
              <div>
                <h2 className="heading text-xl">{record.title}</h2>
                <p className="muted">{record.contact.name}</p>
              </div>
            </div>
            <div className="card p-4 space-y-3">
              <StagePill stage={record.stage} />
              <p>
                <span className="muted">Source: </span>
                {sourceName[record.source]}
              </p>
              <p>
                <span className="muted">Value: </span>
                {record.valueMinor === null ? "—" : formatMoney(record.valueMinor, currency)}
              </p>
              <p className="break-all">
                {record.contact.email ?? record.contact.phoneE164 ?? "No contact info"}
              </p>
              {record.interest && <p>{record.interest}</p>}
            </div>
            <h3 className="heading text-lg">Timeline</h3>
            <RecordTimeline
              notes={record.notes.slice(0, 30)}
              events={record.events.slice(0, 30)}
              tasks={record.tasks.slice(0, 30)}
              timezone={timezone}
            />
          </>
        ) : (
          <div aria-busy="true" aria-label="Loading details" className="space-y-4">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="skeleton-block h-12" />
            ))}
          </div>
        )}
      </div>
    </dialog>
  );
}
