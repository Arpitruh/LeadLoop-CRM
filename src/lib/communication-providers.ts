import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { tenantDb } from "@/lib/tenant-db";
import { ApiError } from "@/lib/api-error";
export const WHATSAPP = "WHATSAPP_CLOUD",
  GMAIL = "GMAIL",
  EMAIL_PROVIDER = "NOTIFICATION_SERVICE";
const regularBusiness = (id: string | undefined): id is string =>
  Boolean(id && !id.startsWith("demo-business-"));
export function whatsappConfigured(businessId: string) {
  return (
    regularBusiness(process.env.WHATSAPP_BUSINESS_ID) &&
    businessId === process.env.WHATSAPP_BUSINESS_ID &&
    Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN &&
      process.env.WHATSAPP_APP_SECRET &&
      process.env.WHATSAPP_VERIFY_TOKEN &&
      /^\d+$/.test(process.env.WHATSAPP_PHONE_NUMBER_ID ?? "") &&
      /^v\d+\.\d+$/.test(process.env.WHATSAPP_GRAPH_VERSION ?? ""),
    )
  );
}
export function gmailConfigured(businessId: string) {
  return (
    regularBusiness(process.env.GMAIL_BUSINESS_ID) &&
    businessId === process.env.GMAIL_BUSINESS_ID &&
    Boolean(
      process.env.GMAIL_CLIENT_ID &&
      process.env.GMAIL_CLIENT_SECRET &&
      process.env.GMAIL_REFRESH_TOKEN &&
      process.env.GMAIL_LABEL_ID &&
      process.env.GMAIL_LABEL_ID.startsWith("Label_"),
    )
  );
}
export function equalSecret(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function validMetaSignature(raw: string, header: string | null, secret: string) {
  return Boolean(
    secret &&
    header &&
    /^sha256=[a-f0-9]{64}$/.test(header) &&
    equalSecret(header, "sha256=" + createHmac("sha256", secret).update(raw).digest("hex")),
  );
}
export function providerDate(value: string | number, unit: "seconds" | "milliseconds") {
  const n = Number(value) * (unit === "seconds" ? 1000 : 1);
  return Number.isFinite(n) && n > 0 && n <= Date.now() + 300_000 ? new Date(n) : null;
}
export function nextWhatsAppStatus(current: string, incoming: string) {
  const ranks: Record<string, number> = {
    SENDING: 0,
    UNKNOWN: 0,
    ACCEPTED: 1,
    SENT: 2,
    DELIVERED: 3,
    READ: 4,
  };
  if (incoming === "FAILED")
    return ["SENDING", "UNKNOWN", "ACCEPTED", "SENT"].includes(current) ? incoming : current;
  if (!["SENT", "DELIVERED", "READ"].includes(incoming)) return current;
  if (current === "FAILED") return incoming === "SENT" ? current : incoming;
  return (ranks[incoming] ?? -1) > (ranks[current] ?? 99) ? incoming : current;
}
export function notificationStatus(value: string) {
  const map: Record<string, string> = {
    pending: "ACCEPTED",
    queued: "ACCEPTED",
    processing: "ACCEPTED",
    retry_scheduled: "ACCEPTED",
    sent: "SENT",
    dead_letter: "FAILED",
    failed: "FAILED",
    expired: "FAILED",
    suppressed: "CANCELLED",
    cancelled: "CANCELLED",
    unknown: "UNKNOWN",
  };
  return Object.hasOwn(map, value) ? map[value] : null;
}
export function senderEmail(value: string) {
  const m = value.match(/<([^<>]+)>\s*$/);
  const address = (m?.[1] ?? value).trim().toLowerCase();
  return z.email().safeParse(address).success ? address : null;
}
export function senderPhone(value: string) {
  return /^\d{7,15}$/.test(value) ? "+" + value : null;
}

// Only an unambiguous active lead may receive automatically imported content.
// Unknown/ambiguous senders are not persisted or used to open a reply window.
export async function importInbound(input: {
  businessId: string;
  provider: typeof WHATSAPP | typeof GMAIL;
  providerMessageId: string;
  timestamp: Date;
  sender: string;
  subject?: string;
  body: string;
  providerThreadId?: string;
  providerMetadata?: Prisma.InputJsonValue;
}) {
  if (!regularBusiness(input.businessId)) return false;
  const channel = input.provider === WHATSAPP ? "WHATSAPP" : "EMAIL";
  return tenantDb(input.businessId).$transaction(async (tx) => {
    const contacts = await tx.contact.findMany({
      where: {
        businessId: input.businessId,
        ...(channel === "WHATSAPP"
          ? { phoneE164: input.sender }
          : { email: { equals: input.sender, mode: "insensitive" } }),
      },
      select: { id: true },
      take: 2,
    });
    if (contacts.length !== 1) return false;
    // A verified STOP must suppress the phone even if there are zero or multiple open leads.
    if (channel === "WHATSAPP" && /^(stop|unsubscribe|opt out|cancel)$/i.test(input.body.trim()))
      await tx.contact.update({
        where: { id: contacts[0].id, businessId: input.businessId },
        data: {
          doNotContact: true,
          whatsappOptInAt: null,
          whatsappOptInPhone: null,
          whatsappOptInSource: null,
        },
      });
    const leads = await tx.lead.findMany({
      where: {
        businessId: input.businessId,
        contactId: contacts[0].id,
        deletedAt: null,
        stage: { notIn: ["WON", "LOST"] },
      },
      select: { id: true },
      take: 2,
    });
    if (leads.length !== 1) return false;
    const result = await tx.communication.createMany({
      data: [
        {
          businessId: input.businessId,
          leadId: leads[0].id,
          actorId: "system:" + input.provider,
          channel,
          direction: "INBOUND",
          subject: input.subject?.slice(0, 180),
          body: input.body.slice(0, 4000),
          status: "RECEIVED",
          provider: input.provider,
          providerMessageId: input.providerMessageId,
          providerThreadId: input.providerThreadId,
          providerMetadata: input.providerMetadata,
          providerTimestamp: input.timestamp,
          recipient: input.sender,
        },
      ],
      skipDuplicates: true,
    });
    if (result.count) {
      await tx.leadEvent.create({
        data: {
          businessId: input.businessId,
          leadId: leads[0].id,
          action: "COMMUNICATION_RECEIVED",
          toValue: channel,
        },
      });
    }
    return result.count > 0;
  });
}

export async function requireWhatsAppWindow(businessId: string, contactId: string, phone: string) {
  const prior = await tenantDb(businessId).communication.findFirst({
    where: {
      businessId,
      provider: WHATSAPP,
      direction: "INBOUND",
      recipient: phone,
      providerTimestamp: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000), lte: new Date() },
      lead: { contactId, businessId, deletedAt: null },
    },
    select: { id: true },
  });
  if (!prior)
    throw new ApiError(
      400,
      "WHATSAPP_WINDOW",
      "A verified inbound WhatsApp message within the last 24 hours is required",
    );
}
