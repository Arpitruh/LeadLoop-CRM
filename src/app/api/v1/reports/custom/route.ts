import { withApiMetrics } from "@/lib/api-metrics";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { requireWorkspace, requireCapability } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { hasCapability } from "@/lib/permissions";
import { requireSameOrigin } from "@/lib/origin";
import { durableLimit } from "@/lib/durable-rate-limit";
import { ApiError, fail, jsonBody, ok } from "@/lib/http";
import {
  buildReport,
  reportBounds,
  reportCsv,
  reportFilters,
  type ReportAggregate,
} from "@/lib/report-builder";

const input = z
  .object({ filters: reportFilters, format: z.enum(["json", "csv"]).default("json") })
  .strict();
const sourceLabels: Record<string, string> = {
  WEBSITE_FORM: "Website",
  WHATSAPP: "WhatsApp",
  INSTAGRAM: "Instagram",
  CALL: "Call",
  REFERRAL: "Referral",
  WALK_IN: "Walk-in",
  OTHER: "Other",
};
const stageLabels: Record<string, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  QUOTE_SENT: "Quote sent",
  WON: "Won",
  LOST: "Lost",
};
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const { filters: f, format } = input.parse(await jsonBody(req));
    if (format === "csv") {
      requireCapability(c, "importExport");
      requireRegularUser(c.user);
    }
    const readAll = hasCapability(c.role, "readAll");
    if (!readAll && f.assignee !== undefined && f.assignee !== c.user.id)
      throw new ApiError(403, "FORBIDDEN", "Only your assigned leads are available");
    await durableLimit("custom-report:" + c.businessId + ":" + c.user.id, 20, 60_000);
    const report = await c.db.$transaction(
      async (tx) => {
        const [business, pipelines, members] = await Promise.all([
          tx.business.findUniqueOrThrow({
            where: { id: c.businessId },
            select: { timezone: true },
          }),
          tx.pipeline.findMany({
            where: { businessId: c.businessId },
            select: { id: true, name: true },
          }),
          tx.membership.findMany({
            where: { businessId: c.businessId, ...(!readAll ? { userId: c.user.id } : {}) },
            select: { userId: true, user: { select: { name: true } } },
          }),
        ]);
        if (
          f.pipelineId !== undefined &&
          f.pipelineId !== "" &&
          !pipelines.some((p) => p.id === f.pipelineId)
        )
          throw new ApiError(400, "INVALID_PIPELINE", "Unknown pipeline");
        if (
          f.assignee !== undefined &&
          f.assignee !== "" &&
          !members.some((m) => m.userId === f.assignee)
        )
          throw new ApiError(400, "INVALID_ASSIGNEE", "Unknown assignee");
        const { start, end } = reportBounds(f.from, f.to, business.timezone);
        const dateCol =
          f.dateBasis === "created" ? Prisma.sql`l."createdAt"` : Prisma.sql`l."closedAt"`;
        const month = Prisma.sql`to_char((${dateCol} AT TIME ZONE 'UTC') AT TIME ZONE ${business.timezone},'YYYY-MM')`;
        const dimension = {
          source: Prisma.sql`l."source"::text`,
          assignee: Prisma.sql`l."assignedToId"`,
          pipeline: Prisma.sql`l."pipelineId"`,
          month,
          stage: Prisma.sql`l."stage"::text`,
        }[f.groupBy];
        // Fixed SQL expressions only; every user-controlled value is bound. All rows
        // are additionally protected by the restricted tenant role and explicit scope.
        const conditions = [
          Prisma.sql`l."businessId"=${c.businessId} AND l."deletedAt" IS NULL`,
          Prisma.sql`${dateCol} >= (${start.toISOString()}::timestamptz AT TIME ZONE 'UTC') AND ${dateCol} < (${end.toISOString()}::timestamptz AT TIME ZONE 'UTC')`,
        ];
        if (!readAll) conditions.push(Prisma.sql`l."assignedToId"=${c.user.id}`);
        if (f.dateBasis === "closed") conditions.push(Prisma.sql`l."stage" IN ('WON','LOST')`);
        if (f.source) conditions.push(Prisma.sql`l."source"::text=${f.source}`);
        if (f.stage) conditions.push(Prisma.sql`l."stage"::text=${f.stage}`);
        if (f.currency) conditions.push(Prisma.sql`l."currencyCode"=${f.currency}`);
        if (f.pipelineId !== undefined)
          conditions.push(
            f.pipelineId === ""
              ? Prisma.sql`l."pipelineId" IS NULL`
              : Prisma.sql`l."pipelineId"=${f.pipelineId}`,
          );
        if (f.assignee !== undefined)
          conditions.push(
            f.assignee === ""
              ? Prisma.sql`l."assignedToId" IS NULL`
              : Prisma.sql`l."assignedToId"=${f.assignee}`,
          );
        const raw = await tx.$queryRaw<
          (Omit<ReportAggregate, "count" | "valuedCount" | "valueMinor"> & {
            count: bigint;
            valuedCount: bigint;
            valueMinor: bigint;
          })[]
        >`
    WITH cohort AS (
      SELECT l."stage"::text AS stage,l."currencyCode",l."valueMinor",${dimension} AS dimension,${month} AS month
      FROM "Lead" l WHERE ${Prisma.join(conditions, " AND ")}
    )
    SELECT 'overall' AS section,NULL::text AS key,stage,"currencyCode",count(*) AS count,count("valueMinor") AS "valuedCount",coalesce(sum("valueMinor"),0) AS "valueMinor"
      FROM cohort GROUP BY stage,"currencyCode"
    UNION ALL
    SELECT 'group',dimension,stage,"currencyCode",count(*),count("valueMinor"),coalesce(sum("valueMinor"),0)
      FROM cohort GROUP BY dimension,stage,"currencyCode"
    UNION ALL
    SELECT 'month',month,stage,"currencyCode",count(*),count("valueMinor"),coalesce(sum("valueMinor"),0)
      FROM cohort GROUP BY month,stage,"currencyCode"
   `;
        if (raw.length > 10000)
          throw new ApiError(422, "REPORT_RANGE", "Select a narrower report scope");
        const rows: ReportAggregate[] = raw.map((r) => {
          const count = Number(r.count),
            valuedCount = Number(r.valuedCount),
            valueMinor = Number(r.valueMinor);
          if (![count, valuedCount, valueMinor].every(Number.isSafeInteger))
            throw new ApiError(422, "REPORT_RANGE", "Select a narrower report scope");
          return { ...r, count, valuedCount, valueMinor };
        });
        function label(key: string | null) {
          if (f.groupBy === "assignee")
            return key
              ? (members.find((m) => m.userId === key)?.user.name ?? "Former member")
              : "Unassigned";
          if (f.groupBy === "pipeline")
            return key
              ? (pipelines.find((p) => p.id === key)?.name ?? "Former pipeline")
              : "Standard sales";
          if (f.groupBy === "source") return sourceLabels[key ?? ""] ?? "Other";
          if (f.groupBy === "stage") return stageLabels[key ?? ""] ?? "Unknown";
          return key ?? "Unknown";
        }
        return buildReport(rows, f, business.timezone, label);
      },
      { isolationLevel: "RepeatableRead" },
    );
    if (format === "csv")
      return new Response(reportCsv(report), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": "attachment; filename=leadloop-custom-report.csv",
          "Cache-Control": "no-store",
        },
      });
    return ok(report);
  } catch (e) {
    return fail(e);
  }
}

export const POST = withApiMetrics("/api/v1/reports/custom", "POST", handlePOST);
