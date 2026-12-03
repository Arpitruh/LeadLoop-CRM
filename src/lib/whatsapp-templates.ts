import { z } from "zod";
import { createHash } from "node:crypto";
import { ApiError } from "@/lib/api-error";
import { whatsappConfigured } from "@/lib/communication-providers";
export type WhatsAppTemplate = {
  name: string;
  language: string;
  body: string;
  parameterCount: number;
  version: string;
};
const nameSchema = z.string().regex(/^[a-z0-9_]{1,128}$/);
const languageSchema = z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/);
export const templateInput = z.object({
  name: nameSchema,
  language: languageSchema,
  version: z.string().regex(/^[a-f0-9]{64}$/),
  parameters: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(200)
        .refine((v) => !/[\r\n\t]/.test(v), "Use single-line parameters"),
    )
    .max(10),
});
const definition = z.object({
  name: nameSchema,
  language: languageSchema,
  status: z.string(),
  category: z.string(),
  parameter_format: z.string().optional(),
  components: z.array(z.object({ type: z.string(), text: z.string().optional() })).max(10),
});
export function approvedTemplates(value: unknown): WhatsAppTemplate[] {
  const list = z.object({ data: z.array(z.unknown()).max(100) }).parse(value);
  const result: WhatsAppTemplate[] = [];
  for (const raw of list.data) {
    const parsed = definition.safeParse(raw);
    if (!parsed.success) continue;
    const t = parsed.data;
    if (
      t.status !== "APPROVED" ||
      t.category !== "UTILITY" ||
      (t.parameter_format && t.parameter_format !== "POSITIONAL")
    )
      continue;
    // Intentionally support only plain body templates. Media, button, authentication and marketing formats are excluded.
    if (t.components.length !== 1 || t.components[0].type !== "BODY") continue;
    const body = t.components[0].text;
    if (!body || body.length > 1024) continue;
    const placeholders = [...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
    if (/\{\{|\}\}/.test(body.replace(/\{\{\d+\}\}/g, ""))) continue;
    const count = Math.max(0, ...placeholders);
    if (
      count > 10 ||
      placeholders.some((n) => n < 1) ||
      Array.from({ length: count }, (_, i) => i + 1).some((n) => !placeholders.includes(n))
    )
      continue;
    if (!result.some((x) => x.name === t.name && x.language === t.language))
      result.push({
        name: t.name,
        language: t.language,
        body,
        parameterCount: count,
        version: createHash("sha256")
          .update(JSON.stringify([t.name, t.language, body]))
          .digest("hex"),
      });
  }
  return result;
}
export function renderTemplate(template: WhatsAppTemplate, parameters: string[]) {
  if (parameters.length !== template.parameterCount)
    throw new ApiError(
      400,
      "TEMPLATE_PARAMETERS",
      "Provide exactly the required template parameters",
    );
  const rendered = template.body.replace(/\{\{(\d+)\}\}/g, (_, n) => parameters[Number(n) - 1]);
  if (rendered.length > 4000)
    throw new ApiError(400, "TEMPLATE_PARAMETERS", "Rendered message is too long");
  return rendered;
}
export function templatePayload(template: WhatsAppTemplate, parameters: string[]) {
  return {
    name: template.name,
    language: { code: template.language },
    ...(parameters.length
      ? {
          components: [
            { type: "body", parameters: parameters.map((text) => ({ type: "text", text })) },
          ],
        }
      : {}),
  };
}
export function whatsappTemplatesConfigured(businessId: string) {
  return whatsappConfigured(businessId) && /^\d+$/.test(process.env.WHATSAPP_WABA_ID ?? "");
}
export async function fetchApprovedTemplates(businessId: string) {
  if (!whatsappTemplatesConfigured(businessId))
    throw new ApiError(503, "TEMPLATES_NOT_CONFIGURED", "WhatsApp templates are not configured");
  const url = new URL(
    "https://graph.facebook.com/" +
      process.env.WHATSAPP_GRAPH_VERSION +
      "/" +
      process.env.WHATSAPP_WABA_ID +
      "/message_templates",
  );
  url.searchParams.set("fields", "name,language,status,category,parameter_format,components");
  url.searchParams.set("limit", "100");
  try {
    const r = await fetch(url, {
      headers: { authorization: "Bearer " + process.env.WHATSAPP_ACCESS_TOKEN },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error("Provider rejected catalog request");
    const reader = r.body?.getReader();
    if (!reader) throw new Error("Empty provider response");
    let size = 0;
    const chunks: Uint8Array[] = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 1000000) {
          await reader.cancel();
          throw new Error("Catalog too large");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    return approvedTemplates(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } catch {
    throw new ApiError(
      502,
      "TEMPLATE_PROVIDER_ERROR",
      "Unable to verify approved WhatsApp templates",
    );
  }
}
export function hasTemplateConsent(contact: {
  phoneE164: string | null;
  consentAt: Date | null;
  doNotContact: boolean;
  whatsappOptInAt: Date | null;
  whatsappOptInPhone: string | null;
}) {
  return Boolean(
    contact.phoneE164 &&
    contact.consentAt &&
    !contact.doNotContact &&
    contact.whatsappOptInAt &&
    contact.whatsappOptInPhone === contact.phoneE164,
  );
}
