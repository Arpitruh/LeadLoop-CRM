import { withApiMetrics } from "@/lib/api-metrics";
import { z } from "zod";
import { requireWorkspace } from "@/lib/tenant";
import { hasCapability } from "@/lib/permissions";
import { visibleLeadWhere } from "@/lib/lead-service";
import { requireSameOrigin } from "@/lib/origin";
import { requireRegularUser } from "@/lib/demo";
import { durableLimit } from "@/lib/durable-rate-limit";
import { ApiError, fail, jsonBody, ok } from "@/lib/http";
import {
  assessLead,
  forecastPipeline,
  followUpDraft,
  summarizeConversation,
} from "@/lib/sales-assistant";
import type { Prisma } from "@/generated/prisma/client";

const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("overview") }),
  z.object({
    action: z.literal("lead"),
    leadId: z.string().min(1).max(200),
    generate: z.enum(["summary", "draft"]).optional(),
  }),
]);
const recorded = { in: ["LOGGED", "SENT", "DELIVERED", "READ", "RECEIVED"] };
const SAMPLE_SIZE = 150;
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const input = inputSchema.parse(await jsonBody(req));
    const base = visibleLeadWhere(c.businessId, c.user.id, c.role);
    const now = new Date(),
      cutoff = new Date(now.getTime() - 7 * 86400000);
    const openTask = {
      status: "OPEN" as const,
      ...(!hasCapability(c.role, "readAll") ? { assignedToId: c.user.id } : {}),
    };
    const signals = {
      id: true,
      title: true,
      stage: true,
      valueMinor: true,
      currencyCode: true,
      updatedAt: true,
      contact: { select: { doNotContact: true, consentAt: true } },
      _count: { select: { tasks: { where: openTask } } },
      tasks: { where: { ...openTask, dueAt: { lt: now } }, select: { id: true }, take: 1 },
      communications: {
        where: {
          direction: "INBOUND",
          status: recorded,
          OR: [
            { providerTimestamp: { gte: cutoff, lte: now } },
            { providerTimestamp: null, createdAt: { gte: cutoff, lte: now } },
          ],
        },
        select: { createdAt: true, providerTimestamp: true },
        take: 1,
      },
    } satisfies Prisma.LeadSelect;
    function assess(lead: Prisma.LeadGetPayload<{ select: typeof signals }>) {
      return assessLead(
        {
          ...lead,
          openTasks: lead._count.tasks,
          hasOverdueTask: lead.tasks.length > 0,
          lastInboundAt:
            lead.communications[0]?.providerTimestamp ?? lead.communications[0]?.createdAt ?? null,
        },
        now,
      );
    }
    if (input.action === "overview") {
      const open = { ...base, stage: { notIn: ["WON", "LOST"] as ("WON" | "LOST")[] } };
      const [groups, leads, openCount] = await Promise.all([
        c.db.lead.groupBy({
          by: ["stage", "currencyCode"],
          where: base,
          _sum: { valueMinor: true },
          _count: { _all: true, valueMinor: true },
        }),
        c.db.lead.findMany({
          where: open,
          select: signals,
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          take: SAMPLE_SIZE,
        }),
        c.db.lead.count({ where: open }),
      ]);
      const ranked = leads
        .map((l) => ({
          id: l.id,
          title: l.title,
          stage: l.stage,
          valueMinor: l.valueMinor,
          currencyCode: l.currencyCode,
          ...assess(l),
        }))
        .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.id.localeCompare(b.id));
      return ok({
        forecast: forecastPipeline(groups),
        leads: ranked,
        openCount,
        sampleSize: leads.length,
      });
    }
    const lead = await c.db.lead.findFirst({
      where: { ...base, id: input.leadId },
      select: signals,
    });
    if (!lead) throw new ApiError(404, "NOT_FOUND", "Lead not found");
    const assessment = assess(lead);
    const messages = await c.db.communication.findMany({
      where: { businessId: c.businessId, leadId: lead.id, lead: base, status: recorded },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 8,
      select: {
        channel: true,
        direction: true,
        status: true,
        createdAt: true,
        subject: true,
        body: true,
      },
    });
    const conversation = summarizeConversation(messages),
      draft = followUpDraft(lead.stage, assessment);
    let ai: string | null = null;
    if (input.generate) {
      requireRegularUser(c.user);
      if (input.generate === "draft" && !draft)
        throw new ApiError(
          400,
          "CONSENT",
          "Drafts require an open lead with recorded contact consent",
        );
      if (!process.env.OPENAI_API_KEY || !process.env.OPENAI_MODEL)
        throw new ApiError(503, "AI_NOT_CONFIGURED", "AI provider is not configured");
      await durableLimit("ai:" + c.businessId, 5, 60_000);
      // Only fixed stage/action labels and counts leave the workspace. Never include
      // lead IDs, titles, contact details, message subjects, excerpts or free-form text.
      const facts = {
        stage: lead.stage,
        action: assessment.action,
        score: assessment.score,
        openTasks: assessment.openTasks,
        hasOverdueTask: assessment.hasOverdueTask,
        recentInbound: assessment.recentInbound,
        conversation: {
          count: conversation.count,
          inbound: conversation.inbound,
          outbound: conversation.outbound,
        },
      };
      try {
        const response = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + process.env.OPENAI_API_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: process.env.OPENAI_MODEL,
            messages: [
              {
                role: "system",
                content:
                  input.generate === "draft"
                    ? "Write one concise, friendly sales follow-up draft from the supplied CRM facts. No invented names, products, promises, prices or dates. Ask for a next step. Plain text only; this will not be sent automatically."
                    : "Summarize only the supplied conversation metadata and suggest a next step. Do not infer message content, intent or sentiment. Plain text only.",
              },
              { role: "user", content: JSON.stringify(facts) },
            ],
            max_completion_tokens: 350,
          }),
          signal: AbortSignal.timeout(20_000),
        });
        if (!response.ok) throw Error("Provider rejected request");
        const payload = await response.json();
        ai = z.string().trim().min(1).max(4000).parse(payload.choices?.[0]?.message?.content);
      } catch {
        throw new ApiError(
          502,
          "AI_PROVIDER",
          "AI provider unavailable; local analysis is still available",
        );
      }
    }
    return ok({
      id: lead.id,
      title: lead.title,
      stage: lead.stage,
      assessment,
      conversation,
      draft,
      ai,
      generated: input.generate ?? null,
    });
  } catch (e) {
    return fail(e);
  }
}

export const POST = withApiMetrics("/api/v1/intelligence/assistant", "POST", handlePOST);
