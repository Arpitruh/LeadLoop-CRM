import { z } from "zod";
import { tenantDb } from "@/lib/tenant-db";
import { ok, fail, ApiError } from "@/lib/http";
import {
  WHATSAPP,
  whatsappConfigured,
  validMetaSignature,
  equalSecret,
  providerDate,
  senderPhone,
  importInbound,
  nextWhatsAppStatus,
} from "@/lib/communication-providers";
const message = z.object({
  id: z.string().min(1).max(300),
  from: z.string().max(30),
  type: z.string(),
  timestamp: z.string(),
  text: z.object({ body: z.string().max(16000) }).optional(),
});
const status = z.object({
  id: z.string().min(1).max(300),
  status: z.string(),
  timestamp: z.string(),
  recipient_id: z.string(),
  biz_opaque_callback_data: z.string().max(256).optional(),
});
const payload = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          field: z.string(),
          value: z.object({
            metadata: z.object({ phone_number_id: z.string() }).optional(),
            messages: z.array(message).optional(),
            statuses: z.array(status).optional(),
          }),
        }),
      ),
    }),
  ),
});
function business() {
  const id = process.env.WHATSAPP_BUSINESS_ID ?? "";
  if (!whatsappConfigured(id))
    throw new ApiError(503, "WHATSAPP_NOT_CONFIGURED", "WhatsApp is not configured");
  return id;
}
export async function GET(req: Request) {
  try {
    business();
    const query = new URL(req.url).searchParams,
      challenge = query.get("hub.challenge");
    if (
      query.get("hub.mode") !== "subscribe" ||
      !challenge ||
      challenge.length > 512 ||
      !equalSecret(query.get("hub.verify_token") ?? "", process.env.WHATSAPP_VERIFY_TOKEN!)
    )
      throw new ApiError(403, "INVALID_TOKEN", "Invalid webhook verification");
    return new Response(challenge, {
      headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
    });
  } catch (e) {
    return fail(e);
  }
}
export async function POST(req: Request) {
  try {
    const businessId = business();
    const prisma = tenantDb(businessId);
    const raw = await req.text();
    if (raw.length > 256000) throw new ApiError(413, "TOO_LARGE", "Payload too large");
    if (
      !validMetaSignature(
        raw,
        req.headers.get("x-hub-signature-256"),
        process.env.WHATSAPP_APP_SECRET!,
      )
    )
      throw new ApiError(401, "INVALID_SIGNATURE", "Invalid webhook signature");
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ApiError(400, "INVALID_JSON", "Invalid JSON");
    }
    const event = payload.parse(parsed);
    let imported = 0,
      updated = 0;
    for (const entry of event.entry)
      for (const change of entry.changes) {
        const v = change.value;
        if (
          change.field !== "messages" ||
          v.metadata?.phone_number_id !== process.env.WHATSAPP_PHONE_NUMBER_ID
        )
          continue;
        for (const m of v.messages ?? []) {
          const sender = senderPhone(m.from),
            timestamp = providerDate(m.timestamp, "seconds");
          if (!sender || !timestamp || m.type !== "text" || !m.text?.body.trim()) continue;
          if (
            await importInbound({
              businessId,
              provider: WHATSAPP,
              providerMessageId: m.id,
              timestamp,
              sender,
              body: m.text.body,
            })
          )
            imported++;
        }
        for (const s of v.statuses ?? []) {
          const sender = senderPhone(s.recipient_id),
            timestamp = providerDate(s.timestamp, "seconds"),
            incoming = s.status.toUpperCase();
          if (!sender || !timestamp || !["SENT", "DELIVERED", "READ", "FAILED"].includes(incoming))
            continue;
          const result = await prisma.$transaction(async (tx) => {
            const rows = await tx.$queryRaw<
              {
                id: string;
                status: string;
                providerMessageId: string | null;
                providerStatusAt: Date | null;
              }[]
            >`SELECT id,status,"providerMessageId","providerStatusAt" FROM "Communication" WHERE "businessId"=${businessId} AND provider=${WHATSAPP} AND direction='OUTBOUND' AND recipient=${sender} AND ("providerMessageId"=${s.id} OR (id=${s.biz_opaque_callback_data ?? ""} AND "providerMessageId" IS NULL)) FOR UPDATE`;
            const row = rows[0];
            if (rows.length !== 1 || !row) return false;
            const next = nextWhatsAppStatus(row.status, incoming);
            if (next === row.status) return false;
            // Delayed failed receipts must not overwrite a newer successful state.
            if (
              incoming === "FAILED" &&
              row.providerStatusAt &&
              timestamp.getTime() + 1000 < row.providerStatusAt.getTime() &&
              row.status === "SENT"
            )
              return false;
            await tx.communication.update({
              where: { id: row.id },
              data: { providerMessageId: s.id, status: next, providerStatusAt: timestamp },
            });
            return true;
          });
          if (result) updated++;
        }
      }
    return ok({ received: true, imported, updated });
  } catch (e) {
    return fail(e);
  }
}
