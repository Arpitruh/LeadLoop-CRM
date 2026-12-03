import Link from "next/link";
import { Inbox, ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
export const stages = ["NEW", "CONTACTED", "QUOTE_SENT", "WON", "LOST"] as const;
export const stageName: Record<string, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  QUOTE_SENT: "Quote sent",
  WON: "Won",
  LOST: "Lost",
};
export const sourceName: Record<string, string> = {
  WEBSITE_FORM: "Website",
  WHATSAPP: "WhatsApp",
  INSTAGRAM: "Instagram",
  CALL: "Call",
  REFERRAL: "Referral",
  WALK_IN: "Walk-in",
  OTHER: "Other",
};
const stageColors: Record<string, string> = {
  NEW: "bg-sky-50 text-sky-700 border border-sky-100",
  CONTACTED: "bg-violet-50 text-violet-700 border border-violet-100",
  QUOTE_SENT: "bg-amber-50 text-amber-700 border border-amber-100",
  WON: "bg-emerald-50 text-emerald-700 border border-emerald-100",
  LOST: "bg-rose-50 text-rose-700 border border-rose-100",
};
export function StagePill({ stage }: { stage: string }) {
  return (
    <span className={`pill ${stageColors[stage] || "bg-slate-100 text-slate-700"}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {stageName[stage] || stage}
    </span>
  );
}
export function formatMoney(minor?: number | null, currency = "INR") {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format((minor || 0) / 100);
}
export function formatDate(date: Date | string | null | undefined, timezone = "Asia/Kolkata") {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: timezone }).format(
    new Date(date),
  );
}
export function Heading({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-wrap justify-between items-start gap-4">
      <div className="min-w-0 break-words">
        <h1 className="heading text-[27px] md:text-[31px] leading-tight">{title}</h1>
        {subtitle && <p className="muted text-sm mt-2">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
export function Empty({
  title,
  description,
  href,
  label,
}: {
  title: string;
  description: string;
  href?: string;
  label?: string;
}) {
  return (
    <div className="flex min-h-60 flex-col items-center justify-center p-6 text-center">
      <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mb-4">
        <Inbox className="text-slate-500" />
      </div>
      <h3 className="font-bold text-base">{title}</h3>
      <p className="text-sm muted mt-2 max-w-sm">{description}</p>
      {href && (
        <Link href={href} className="btn btn-primary mt-5">
          {label || "Get started"}
          <ArrowUpRight size={15} />
        </Link>
      )}
    </div>
  );
}
export function Avatar({ name }: { name: string }) {
  return (
    <span
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full avatar-token text-xs font-semibold"
      data-hue={name.charCodeAt(0) % 5}
    >
      {name
        .split(" ")
        .slice(0, 2)
        .map((s) => s[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
