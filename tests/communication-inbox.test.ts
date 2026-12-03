import { describe, it, expect } from "vitest";
import {
  conversationKey,
  groupConversations,
  replySubject,
  type InboxRecord,
} from "@/lib/communication-inbox";
const row = {
  id: "1",
  leadId: "lead-a",
  actorId: "user",
  channel: "EMAIL",
  direction: "INBOUND",
  subject: "Brief",
  body: "hello",
  status: "RECEIVED",
  provider: "GMAIL",
  providerThreadId: "thread",
  linkedThreadId: null,
  providerMetadata: null,
  createdAt: "2026-12-03T00:00:00Z",
  updatedAt: "2026-12-03T00:00:00Z",
  providerTimestamp: null,
  scheduledAt: null,
  lead: { title: "Lead", contact: { name: "Contact" } },
  read: false,
} satisfies InboxRecord;
describe("inbox conversation grouping", () => {
  it("links a local reply to the original Gmail thread without misrepresenting provider identity", () => {
    const reply = {
      ...row,
      id: "2",
      provider: null,
      providerThreadId: null,
      linkedThreadId: "thread",
      direction: "OUTBOUND",
      read: true,
      createdAt: "2026-12-03T01:00:00Z",
    };
    expect(conversationKey(row)).toBe(conversationKey(reply));
    expect(groupConversations([row, reply])).toMatchObject([
      { count: 2, unread: 1, latest: { id: "2" } },
    ]);
    expect(conversationKey({ ...row, leadId: "lead-b" })).not.toBe(conversationKey(row));
    expect(conversationKey({ ...row, providerThreadId: "other" })).not.toBe(conversationKey(row));
    expect(conversationKey({ ...row, provider: null })).not.toBe(conversationKey(row));
  });
  it("adds one reply prefix and enforces subject length", () => {
    expect(replySubject("Brief")).toBe("Re: Brief");
    expect(replySubject("RE: Brief")).toBe("RE: Brief");
    expect(replySubject("x".repeat(180))).toHaveLength(180);
  });
});
