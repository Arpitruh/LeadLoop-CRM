import { withApiMetrics } from "@/lib/api-metrics";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { requireWorkspace, requireCapability } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { jsonBody, ok, fail, ApiError } from "@/lib/http";
import { documentItems, documentTotal } from "@/lib/revenue";
const action = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("product"),
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).optional(),
    unitPriceMinor: z.number().int().min(0).max(2_000_000_000),
  }),
  z.object({
    kind: z.literal("document"),
    leadId: z.string(),
    type: z.enum(["QUOTE", "INVOICE"]),
    items: z
      .array(z.object({ productId: z.string(), quantity: z.number().int().min(1).max(10000) }))
      .min(1)
      .max(30),
    dueAt: z.iso.datetime({ offset: true }).optional(),
  }),
  z.object({ kind: z.literal("issue"), id: z.string() }),
  z.object({ kind: z.literal("convert"), id: z.string() }),
  z.object({
    kind: z.literal("payment"),
    id: z.string(),
    amountMinor: z.number().int().positive().max(2_000_000_000),
    reference: z.string().trim().min(3).max(100),
  }),
]);
async function handleGET() {
  try {
    const c = await requireWorkspace();
    requireCapability(c, "manageRevenue");
    const [products, documents] = await Promise.all([
      c.db.product.findMany({
        where: { businessId: c.businessId },
        orderBy: { name: "asc" },
        take: 500,
      }),
      c.db.salesDocument.findMany({
        where: { businessId: c.businessId },
        include: { payments: true },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    ]);
    return ok({ products, documents });
  } catch (e) {
    return fail(e);
  }
}
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireCapability(c, "manageRevenue");
    requireRegularUser(c.user);
    const a = action.parse(await jsonBody(req));
    const result = await c.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${c.businessId} FOR UPDATE`;
      await tx.workspaceAudit.create({
        data: {
          businessId: c.businessId,
          actorId: c.user.id,
          action: "REVENUE_" + a.kind.toUpperCase(),
          target: "id" in a ? a.id : undefined,
        },
      });
      if (a.kind === "product")
        return tx.product.create({
          data: {
            businessId: c.businessId,
            name: a.name,
            description: a.description,
            unitPriceMinor: a.unitPriceMinor,
          },
        });
      if (a.kind === "document") {
        const lead = await tx.lead.findFirst({
          where: { id: a.leadId, businessId: c.businessId, deletedAt: null },
          select: { id: true, currencyCode: true },
        });
        if (!lead) throw new ApiError(404, "NOT_FOUND", "Lead not found");
        const products = await tx.product.findMany({
          where: {
            businessId: c.businessId,
            active: true,
            id: { in: a.items.map((i) => i.productId) },
          },
        });
        const items = a.items.map((i) => {
          const p = products.find((x) => x.id === i.productId);
          if (!p) throw new ApiError(400, "PRODUCT", "Invalid product");
          return { ...i, name: p.name, unitPriceMinor: p.unitPriceMinor };
        });
        let totalMinor: number;
        try {
          totalMinor = documentTotal(documentItems.parse(items));
        } catch {
          throw new ApiError(400, "TOTAL", "Invalid document total");
        }
        return tx.salesDocument.create({
          data: {
            businessId: c.businessId,
            leadId: a.leadId,
            kind: a.type,
            number: a.type + "-" + randomUUID().slice(0, 12).toUpperCase(),
            currencyCode: lead.currencyCode,
            items,
            totalMinor,
            dueAt: a.dueAt ? new Date(a.dueAt) : null,
          },
        });
      }
      const row = await tx.salesDocument.findFirst({
        where: { id: a.id, businessId: c.businessId },
      });
      if (!row) throw new ApiError(404, "NOT_FOUND", "Document not found");
      if (a.kind === "issue") {
        if (row.state !== "DRAFT") throw new ApiError(409, "STATE", "Document already issued");
        return tx.salesDocument.update({ where: { id: row.id }, data: { state: "ISSUED" } });
      }
      if (a.kind === "convert") {
        if (row.kind !== "QUOTE" || row.state !== "ISSUED")
          throw new ApiError(409, "STATE", "Issue a quotation before converting it");
        await tx.salesDocument.update({ where: { id: row.id }, data: { state: "CONVERTED" } });
        return tx.salesDocument.create({
          data: {
            businessId: c.businessId,
            leadId: row.leadId,
            kind: "INVOICE",
            number: "INVOICE-" + randomUUID().slice(0, 12).toUpperCase(),
            currencyCode: row.currencyCode,
            items: documentItems.parse(row.items),
            totalMinor: row.totalMinor,
            dueAt: row.dueAt,
          },
        });
      }
      if (row.kind !== "INVOICE" || !["ISSUED", "PARTIAL"].includes(row.state))
        throw new ApiError(409, "STATE", "Only issued unpaid invoices accept payments");
      if (row.paidMinor + a.amountMinor > row.totalMinor)
        throw new ApiError(400, "AMOUNT", "Payment exceeds outstanding amount");
      await tx.salesPayment.create({
        data: {
          businessId: c.businessId,
          documentId: row.id,
          amountMinor: a.amountMinor,
          reference: a.reference,
        },
      });
      return tx.salesDocument.update({
        where: { id: row.id },
        data: {
          paidMinor: { increment: a.amountMinor },
          state: row.paidMinor + a.amountMinor === row.totalMinor ? "PAID" : "PARTIAL",
        },
      });
    });
    return ok(result, 201);
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && e.code === "P2002")
      return fail(new ApiError(409, "DUPLICATE", "Product or payment reference already exists"));
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/revenue", "GET", handleGET);
export const POST = withApiMetrics("/api/v1/revenue", "POST", handlePOST);
