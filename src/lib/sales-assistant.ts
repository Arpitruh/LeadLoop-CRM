/** Explainable heuristics, not trained conversion probabilities. No provider or DB access. */
export const stageWeights = { NEW: 20, CONTACTED: 40, QUOTE_SENT: 65, WON: 100, LOST: 0 } as const;
type Stage = keyof typeof stageWeights;
type Signal = {
  stage: Stage;
  valueMinor: number | null;
  updatedAt: Date;
  contact: { doNotContact: boolean; consentAt: Date | null };
  hasOverdueTask: boolean;
  openTasks: number;
  lastInboundAt: Date | null;
};
const day = 86_400_000;
export function assessLead(lead: Signal, now: Date) {
  const closed = lead.stage === "WON" || lead.stage === "LOST";
  const canContact = !closed && !lead.contact.doNotContact && !!lead.contact.consentAt;
  const recentInbound =
    !!lead.lastInboundAt &&
    lead.lastInboundAt <= now &&
    now.getTime() - lead.lastInboundAt.getTime() <= 7 * day;
  const stale = !recentInbound && now.getTime() - lead.updatedAt.getTime() >= 7 * day;
  const factors = [
    { label: "Pipeline stage", points: stageWeights[lead.stage] },
    { label: "Inbound activity in last 7 days", points: recentInbound ? 20 : 0 },
    { label: "Deal value recorded", points: (lead.valueMinor ?? 0) > 0 ? 10 : 0 },
    { label: "Open follow-up planned", points: lead.openTasks > 0 ? 5 : 0 },
    { label: "Overdue follow-up", points: lead.hasOverdueTask ? -10 : 0 },
    { label: "Lead unchanged for 7 days", points: stale ? -10 : 0 },
  ];
  const score = closed
    ? null
    : Math.max(
        0,
        Math.min(
          100,
          factors.reduce((sum, f) => sum + f.points, 0),
        ),
      );
  const action = closed
    ? "Review the closed outcome"
    : lead.contact.doNotContact
      ? "Do not contact; review consent internally"
      : !lead.contact.consentAt
        ? "Verify contact consent before any outreach"
        : lead.hasOverdueTask
          ? "Complete overdue follow-ups"
          : recentInbound
            ? "Review the recent reply and respond"
            : lead.stage === "QUOTE_SENT"
              ? "Check proposal status and clarify next steps"
              : stale
                ? "Review the inactive lead and plan a follow-up"
                : lead.openTasks === 0
                  ? "Schedule the next follow-up"
                  : "Review the planned follow-up";
  return {
    score,
    factors: closed ? [] : factors,
    action,
    canContact,
    hasOverdueTask: lead.hasOverdueTask,
    openTasks: lead.openTasks,
    recentInbound,
    stale,
  };
}
type Group = {
  stage: Stage;
  currencyCode: string;
  _count: { _all: number; valueMinor: number };
  _sum: { valueMinor: number | null };
};
export function forecastPipeline(groups: Group[]) {
  const totals = new Map<
    string,
    {
      currencyCode: string;
      openCount: number;
      unvaluedCount: number;
      openMinor: number;
      weightedMinor: number;
      wonMinor: number;
    }
  >();
  for (const g of groups) {
    const t = totals.get(g.currencyCode) ?? {
      currencyCode: g.currencyCode,
      openCount: 0,
      unvaluedCount: 0,
      openMinor: 0,
      weightedMinor: 0,
      wonMinor: 0,
    };
    const value = g._sum.valueMinor ?? 0;
    if (g.stage === "WON") t.wonMinor += value;
    else if (g.stage !== "LOST") {
      t.openCount += g._count._all;
      t.unvaluedCount += g._count._all - g._count.valueMinor;
      t.openMinor += value;
      t.weightedMinor += (value * stageWeights[g.stage]) / 100;
    }
    totals.set(g.currencyCode, t);
  }
  return [...totals.values()]
    .map((t) => ({ ...t, weightedMinor: Math.round(t.weightedMinor) }))
    .sort((a, b) => a.currencyCode.localeCompare(b.currencyCode));
}
type Message = {
  channel: string;
  direction: string;
  status: string;
  createdAt: Date;
  subject: string | null;
  body: string;
};
export function summarizeConversation(messages: Message[]) {
  return {
    count: messages.length,
    inbound: messages.filter((m) => m.direction === "INBOUND").length,
    outbound: messages.filter((m) => m.direction === "OUTBOUND").length,
    channels: [...new Set(messages.map((m) => m.channel))],
    latest: messages.map((m) => ({
      channel: m.channel,
      direction: m.direction,
      status: m.status,
      createdAt: m.createdAt,
      excerpt: (m.subject ? m.subject + " — " : "") + m.body.slice(0, 240),
    })),
  };
}
export function followUpDraft(stage: Stage, assessment: ReturnType<typeof assessLead>) {
  if (!assessment.canContact) return null;
  if (assessment.recentInbound)
    return "Hi, thank you for getting back to us. I'd like to make sure we address your questions. What would be a convenient next step for you?";
  if (stage === "QUOTE_SENT")
    return "Hi, I wanted to check in on the proposal. Do you have any questions or feedback? I'd be happy to discuss the details and agree on next steps.";
  if (stage === "NEW")
    return "Hi, thank you for your interest. I'd love to learn more about what you're looking for. Would you be available for a brief conversation?";
  return "Hi, I wanted to follow up and see if there is anything else I can help with. Please let me know what would be a convenient time to reconnect.";
}
