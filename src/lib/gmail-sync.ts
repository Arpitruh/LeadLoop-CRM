import { z } from "zod";
import { ApiError } from "@/lib/api-error";
import {
  GMAIL,
  gmailConfigured,
  importInbound,
  providerDate,
  senderEmail,
} from "@/lib/communication-providers";
import { gmailContent, partSchema } from "@/lib/gmail-content";
const listSchema = z.object({
  messages: z
    .array(z.object({ id: z.string().min(1).max(300) }))
    .max(20)
    .optional(),
  nextPageToken: z.string().max(2000).optional(),
});
const messageSchema = z.object({
  id: z.string().min(1).max(300),
  threadId: z.string().min(1).max(300).optional(),
  internalDate: z.string(),
  snippet: z.string().optional(),
  labelIds: z.array(z.string()).optional(),
  payload: partSchema.optional(),
});
class OversizedMessage extends Error {}
async function providerJson(url: string | URL, options: RequestInit, limit = 1500000) {
  const r = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
    redirect: "error",
  });
  if (!r.ok)
    throw new ApiError(
      502,
      "GMAIL_PROVIDER_ERROR",
      "Gmail rejected the request; verify mailbox credentials and label",
    );
  const reader = r.body?.getReader();
  if (!reader) throw new ApiError(502, "GMAIL_PROVIDER_ERROR", "Empty Gmail response");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new OversizedMessage();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new ApiError(502, "GMAIL_PROVIDER_ERROR", "Invalid Gmail response");
  }
}
function partFields(depth: number): string {
  return (
    "mimeType,filename,headers,body(size,data,attachmentId)" +
    (depth ? ",parts(" + partFields(depth - 1) + ")" : "")
  );
}
async function detail(id: string, headers: HeadersInit) {
  const url = new URL(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/" + encodeURIComponent(id),
  );
  url.searchParams.set("format", "full");
  url.searchParams.set(
    "fields",
    "id,threadId,internalDate,snippet,labelIds,payload(" + partFields(5) + ")",
  );
  try {
    return messageSchema.parse(await providerJson(url, { headers }));
  } catch (e) {
    // Large emails with inline attachments use a bounded metadata-only fallback.
    if (!(e instanceof OversizedMessage)) throw e;
    url.searchParams.set("fields", "id,threadId,internalDate,snippet,labelIds,payload(headers)");
    return messageSchema.parse(await providerJson(url, { headers }, 128000));
  }
}
export async function syncGmailPage(businessId: string, pageToken?: string) {
  if (!gmailConfigured(businessId))
    throw new ApiError(503, "GMAIL_NOT_CONFIGURED", "Gmail is not configured for this workspace");
  const token = z.object({ access_token: z.string().min(1) }).parse(
    await providerJson(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        body: new URLSearchParams({
          client_id: process.env.GMAIL_CLIENT_ID!,
          client_secret: process.env.GMAIL_CLIENT_SECRET!,
          refresh_token: process.env.GMAIL_REFRESH_TOKEN!,
          grant_type: "refresh_token",
        }),
      },
      64000,
    ),
  );
  const headers = { authorization: "Bearer " + token.access_token };
  const url = new URL("https://gmail.googleapis.com/gmail/v1/users/me/messages");
  url.searchParams.set("labelIds", process.env.GMAIL_LABEL_ID!);
  url.searchParams.set("maxResults", "10");
  if (pageToken) url.searchParams.set("pageToken", pageToken);
  const list = listSchema.parse(await providerJson(url, { headers }, 128000));
  let imported = 0,
    skipped = 0;
  for (let i = 0; i < (list.messages?.length ?? 0); i += 3) {
    const batch = (list.messages ?? []).slice(i, i + 3);
    const messages = await Promise.all(batch.map((m) => detail(m.id, headers)));
    for (const m of messages) {
      const h = m.payload?.headers ?? [],
        sender = senderEmail(h.find((x) => x.name.toLowerCase() === "from")?.value ?? ""),
        timestamp = providerDate(m.internalDate, "milliseconds");
      if (
        !sender ||
        !timestamp ||
        !m.labelIds?.includes(process.env.GMAIL_LABEL_ID!) ||
        m.labelIds.some((l) => ["SENT", "DRAFT", "SPAM", "TRASH"].includes(l))
      ) {
        skipped++;
        continue;
      }
      const content = gmailContent(m.payload, m.snippet);
      const saved = await importInbound({
        businessId,
        provider: GMAIL,
        providerMessageId: m.id,
        providerThreadId: m.threadId,
        timestamp,
        sender,
        subject: h.find((x) => x.name.toLowerCase() === "subject")?.value,
        body: content.body,
        providerMetadata: content.metadata,
      });
      if (saved) imported++;
      else skipped++;
    }
  }
  return { imported, skipped, nextPageToken: list.nextPageToken ?? null };
}
