import { withApiMetrics } from "@/lib/api-metrics";
import { hasCapability } from "@/lib/permissions";
import { durableLimit } from "@/lib/durable-rate-limit";
import { z } from "zod";
import { requireWorkspace } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { visibleLeadWhere } from "@/lib/lead-service";
import { jsonBody, ok, fail, ApiError } from "@/lib/http";
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const input = z
      .object({
        mode: z.enum(["overdue", "highValue", "inactive", "summary"]),
        thresholdMinor: z.number().int().nonnegative().default(5000000),
        useAI: z.boolean().default(false),
        question: z.string().trim().max(500).optional(),
      })
      .parse(await jsonBody(req));
    const base = visibleLeadWhere(c.businessId, c.user.id, c.role),
      now = new Date(),
      cutoff = new Date(now.getTime() - 7 * 86400000);
    const filter =
      input.mode === "overdue"
        ? {
            tasks: {
              some: {
                status: "OPEN" as const,
                dueAt: { lt: now },
                ...(!hasCapability(c.role, "readAll") ? { assignedToId: c.user.id } : {}),
              },
            },
          }
        : input.mode === "highValue"
          ? { valueMinor: { gte: input.thresholdMinor } }
          : input.mode === "inactive"
            ? { updatedAt: { lt: cutoff }, stage: { notIn: ["WON" as const, "LOST" as const] } }
            : {};
    const [leads, groups, total] = await Promise.all([
      c.db.lead.findMany({
        where: { ...base, ...filter },
        select: { id: true, title: true, stage: true, valueMinor: true, updatedAt: true },
        orderBy: { updatedAt: "asc" },
        take: 100,
      }),
      c.db.lead.groupBy({
        by: ["stage"],
        where: base,
        _count: { _all: true },
        _sum: { valueMinor: true },
      }),
      c.db.lead.count({ where: { ...base, ...filter } }),
    ]);
    let ai: string | null = null;
    if (input.useAI) {
      requireRegularUser(c.user);
      if (!process.env.OPENAI_API_KEY || !process.env.OPENAI_MODEL)
        throw new ApiError(503, "AI_NOT_CONFIGURED", "AI provider is not configured");
      await durableLimit("ai:" + c.businessId, 5, 60000);
      // Only aggregate counts are sent to the model, not contact names, emails or lead titles.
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
                "You are a CRM analysis assistant. Use only the supplied aggregate data, do not invent facts. Return concise observations and recommended next actions. You cannot change CRM records.",
            },
            {
              role: "user",
              content: JSON.stringify({
                question: input.question || "Summarize the current sales pipeline.",
                groups,
                matchingCount: total,
                mode: input.mode,
              }),
            },
          ],
          max_completion_tokens: 500,
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new ApiError(502, "AI_PROVIDER", "AI analysis provider unavailable");
      const data = await response.json();
      ai =
        typeof data.choices?.[0]?.message?.content === "string"
          ? data.choices[0].message.content
          : null;
    }
    return ok({ leads, groups, total, ai });
  } catch (e) {
    return fail(e);
  }
}

export const POST = withApiMetrics("/api/v1/intelligence", "POST", handlePOST);
