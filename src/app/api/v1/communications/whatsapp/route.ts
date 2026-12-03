import { withApiMetrics } from "@/lib/api-metrics";
import { z } from "zod";
import { createHash } from "node:crypto";
import {
  fetchApprovedTemplates,
  templateInput,
  renderTemplate,
  templatePayload,
  hasTemplateConsent,
} from "@/lib/whatsapp-templates";
import { requireWorkspace, assertLeadAccess } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { durableLimit } from "@/lib/durable-rate-limit";
import { jsonBody, ok, fail, ApiError } from "@/lib/http";
import { WHATSAPP, whatsappConfigured, requireWhatsAppWindow } from "@/lib/communication-providers";
const common = { leadId: z.string().min(1).max(100), requestId: z.uuid() };
const schema = z.union([
  z.object({ ...common, template: templateInput, body: z.never().optional() }),
  z.object({ ...common, body: z.string().trim().min(1).max(4000), template: z.never().optional() }),
]);
const responseSchema = z.object({
  messages: z.array(z.object({ id: z.string().min(1).max(300) })).min(1),
});
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    if (!whatsappConfigured(c.businessId))
      throw new ApiError(
        503,
        "WHATSAPP_NOT_CONFIGURED",
        "WhatsApp is not configured for this workspace",
      );
    const input = schema.parse(await jsonBody(req));
    const lead = await c.db.lead.findFirst({
      where: { id: input.leadId, businessId: c.businessId, deletedAt: null },
      include: { contact: true },
    });
    assertLeadAccess(c, lead);
    const template = input.template;
    const fingerprint = template
      ? createHash("sha256").update(JSON.stringify(template)).digest("hex")
      : null;
    const matches = (row: {
      leadId: string;
      actorId: string;
      body: string;
      provider: string | null;
      providerMetadata: unknown;
    }) => {
      const meta = row.providerMetadata as { kind?: string; fingerprint?: string } | null;
      return (
        row.leadId === input.leadId &&
        row.actorId === c.user.id &&
        row.provider === WHATSAPP &&
        (template
          ? meta?.kind === "whatsapp_template" && meta.fingerprint === fingerprint
          : meta?.kind !== "whatsapp_template" && row.body === input.body)
      );
    };
    const previous = await c.db.communication.findUnique({
      where: { businessId_requestId: { businessId: c.businessId, requestId: input.requestId } },
    });
    if (previous) {
      if (!matches(previous)) throw new ApiError(409, "REQUEST_REUSED", "Request ID already used");
      return ok({ id: previous.id, status: previous.status });
    }
    const phone = lead!.contact.phoneE164;
    if (!phone || !lead!.contact.consentAt || lead!.contact.doNotContact)
      throw new ApiError(400, "CONSENT", "A consenting contact with a phone number is required");
    await durableLimit("whatsapp:" + c.businessId, 15, 60000);
    let body: string,
      providerMetadata:
        { kind: string; name: string; language: string; fingerprint: string } | undefined;
    let templateRequest: ReturnType<typeof templatePayload> | undefined;
    if (template) {
      if (!hasTemplateConsent(lead!.contact))
        throw new ApiError(
          400,
          "WHATSAPP_OPT_IN",
          "Recorded WhatsApp template opt-in for this phone is required",
        );
      const approved = (await fetchApprovedTemplates(c.businessId)).find(
        (t) => t.name === template.name && t.language === template.language,
      );
      if (!approved)
        throw new ApiError(
          400,
          "TEMPLATE_NOT_APPROVED",
          "Choose a currently approved utility template",
        );
      if (approved.version !== template.version)
        throw new ApiError(
          409,
          "TEMPLATE_CHANGED",
          "Template content changed. Refresh the catalog and review the preview before sending.",
        );
      body = renderTemplate(approved, template.parameters);
      templateRequest = templatePayload(approved, template.parameters);
      providerMetadata = {
        kind: "whatsapp_template",
        name: template.name,
        language: template.language,
        fingerprint: fingerprint!,
      };
    } else {
      body = input.body!;
      await requireWhatsAppWindow(c.businessId, lead!.contactId, phone);
    }
    const item = await c.db.$transaction(async (tx) => {
      const created = await tx.communication.createMany({
        data: [
          {
            businessId: c.businessId,
            leadId: input.leadId,
            actorId: c.user.id,
            channel: "WHATSAPP",
            direction: "OUTBOUND",
            body,
            providerMetadata,
            status: "SENDING",
            recipient: phone,
            provider: WHATSAPP,
            requestId: input.requestId,
            providerStatusAt: new Date(),
          },
        ],
        skipDuplicates: true,
      });
      const row = await tx.communication.findUniqueOrThrow({
        where: { businessId_requestId: { businessId: c.businessId, requestId: input.requestId } },
      });
      if (!matches(row)) throw new ApiError(409, "REQUEST_REUSED", "Request ID already used");
      if (created.count)
        await tx.leadEvent.create({
          data: {
            businessId: c.businessId,
            leadId: input.leadId,
            actorId: c.user.id,
            action: "COMMUNICATION_LOGGED",
            toValue: "WHATSAPP",
          },
        });
      return { row, created: created.count > 0 };
    });
    if (!item.created) return ok({ id: item.row.id, status: item.row.status });
    // Re-check contact permission/number just before sending. Do not retry uncertain sends.
    const fresh = await c.db.lead.findFirst({
      where: { id: input.leadId, businessId: c.businessId, deletedAt: null },
      include: { contact: true },
    });
    let outcome = "UNKNOWN",
      providerId: string | undefined;
    if (
      !fresh ||
      fresh.contact.phoneE164 !== phone ||
      fresh.contact.doNotContact ||
      !fresh.contact.consentAt ||
      (template && !hasTemplateConsent(fresh.contact))
    )
      outcome = "CANCELLED";
    else {
      try {
        if (!template) await requireWhatsAppWindow(c.businessId, fresh.contactId, phone);
        const url =
          "https://graph.facebook.com/" +
          process.env.WHATSAPP_GRAPH_VERSION +
          "/" +
          process.env.WHATSAPP_PHONE_NUMBER_ID +
          "/messages";
        const response = await fetch(url, {
          method: "POST",
          headers: {
            authorization: "Bearer " + process.env.WHATSAPP_ACCESS_TOKEN,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: phone.slice(1),
            ...(templateRequest
              ? { type: "template", template: templateRequest }
              : { type: "text", text: { body, preview_url: false } }),
            biz_opaque_callback_data: item.row.id,
          }),
          signal: AbortSignal.timeout(12000),
          cache: "no-store",
          redirect: "error",
        });
        if (response.ok) {
          providerId = responseSchema.parse(await response.json()).messages[0].id;
          outcome = "ACCEPTED";
        } else if (
          response.status >= 400 &&
          response.status < 500 &&
          response.status !== 429 &&
          response.status !== 408
        )
          outcome = "FAILED";
      } catch (e) {
        if (e instanceof ApiError && e.code === "WHATSAPP_WINDOW") outcome = "CANCELLED";
      }
    }
    await c.db.$transaction(async (tx) => {
      if (providerId)
        await tx.communication.updateMany({
          where: { id: item.row.id, businessId: c.businessId, providerMessageId: null },
          data: { providerMessageId: providerId },
        });
      await tx.communication.updateMany({
        where: { id: item.row.id, businessId: c.businessId, status: "SENDING" },
        data: { status: outcome, providerStatusAt: new Date() },
      });
    });
    const result = await c.db.communication.findUniqueOrThrow({
      where: { id: item.row.id },
      select: { id: true, status: true },
    });
    return ok(result, 201);
  } catch (e) {
    return fail(e);
  }
}

export const POST = withApiMetrics("/api/v1/communications/whatsapp", "POST", handlePOST);
