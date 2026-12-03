export const communicationChannels = ["EMAIL", "WHATSAPP", "CALL", "MEETING"] as const;
export type CommunicationChannel = (typeof communicationChannels)[number];
export const inboxViews = ["all", "unread", "drafts", "outbound", "scheduled", "failed"] as const;
export type InboxView = (typeof inboxViews)[number];
export type InboxRecord = {
  id: string;
  leadId: string;
  actorId: string;
  channel: string;
  direction: string;
  subject: string | null;
  body: string;
  status: string;
  provider: string | null;
  providerThreadId: string | null;
  linkedThreadId: string | null;
  providerMetadata: unknown;
  createdAt: string;
  updatedAt: string;
  providerTimestamp: string | null;
  scheduledAt: string | null;
  lead: { title: string; contact: { name: string } };
  read: boolean;
};
export type InboxPage = {
  businessId: string;
  userId: string;
  rows: InboxRecord[];
  nextCursor: string | null;
};
export function gmailThreadRef(
  row: Pick<InboxRecord, "channel" | "linkedThreadId" | "provider" | "providerThreadId">,
) {
  return row.channel === "EMAIL"
    ? row.linkedThreadId || (row.provider === "GMAIL" ? row.providerThreadId : null)
    : null;
}
export function conversationKey(row: InboxRecord) {
  return JSON.stringify([row.leadId, row.channel, gmailThreadRef(row)]);
}
export function groupConversations(rows: InboxRecord[]) {
  const groups = new Map<
    string,
    { key: string; latest: InboxRecord; count: number; unread: number }
  >();
  for (const row of rows) {
    const key = conversationKey(row);
    const group = groups.get(key);
    if (group) {
      group.count++;
      group.unread += row.read ? 0 : 1;
      if (
        Date.parse(row.providerTimestamp ?? row.createdAt) >
        Date.parse(group.latest.providerTimestamp ?? group.latest.createdAt)
      )
        group.latest = row;
    } else groups.set(key, { key, latest: row, count: 1, unread: row.read ? 0 : 1 });
  }
  return [...groups.values()];
}
export function replySubject(subject: string | null) {
  return subject ? (/^re:/i.test(subject) ? subject : "Re: " + subject).slice(0, 180) : "";
}
