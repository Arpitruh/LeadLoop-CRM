import { hasCapability } from "@/lib/permissions";
import { visibleLeadWhere, type PolicyContext } from "@/lib/policy";
import type { TenantDb } from "@/lib/tenant-db";
import type { SearchResult } from "@/lib/workspace-search";

const LIMIT = 6;
// Prisma contains uses LIKE/ILIKE. Treat special pattern characters as text.
export function literalSearch(query: string) {
  return query.replace(/[\\%_]/g, "\\$&");
}
function noteExcerpt(body: string, query: string) {
  const start = Math.max(0, body.toLowerCase().indexOf(query.toLowerCase()) - 35);
  return (
    (start ? "…" : "") +
    body.slice(start, start + 120).replace(/\s+/g, " ") +
    (body.length > start + 120 ? "…" : "")
  );
}

export async function searchWorkspace(
  db: TenantDb,
  context: PolicyContext,
  query: string,
): Promise<SearchResult[]> {
  const q = query.trim().slice(0, 100);
  if (q.length < 2) return [];
  const match = { contains: literalSearch(q), mode: "insensitive" as const };
  const leadScope = visibleLeadWhere(context);
  const businessId = context.businessId;
  const readAll = hasCapability(context.role, "readAll");
  return db.$transaction(async (tx) => {
    const leads = await tx.lead.findMany({
      where: {
        ...leadScope,
        OR: [
          { title: match },
          { contact: { name: match } },
          { contact: { email: match } },
          { contact: { phoneE164: match } },
          { contact: { company: { name: match } } },
        ],
      },
      select: { id: true, title: true, stage: true, contact: { select: { name: true } } },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: LIMIT,
    });
    const contacts = readAll
      ? await tx.contact.findMany({
          where: { businessId, OR: [{ name: match }, { email: match }, { phoneE164: match }] },
          select: { id: true, name: true, company: { select: { name: true } } },
          orderBy: [{ name: "asc" }, { id: "asc" }],
          take: LIMIT,
        })
      : [];
    const companies = readAll
      ? await tx.company.findMany({
          where: { businessId, OR: [{ name: match }, { industry: match }, { website: match }] },
          select: { id: true, name: true, industry: true },
          orderBy: [{ name: "asc" }, { id: "asc" }],
          take: LIMIT,
        })
      : [];
    const notes = await tx.note.findMany({
      where: { businessId, body: match, lead: leadScope },
      select: { id: true, body: true, leadId: true, lead: { select: { title: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: LIMIT,
    });
    return [
      ...leads.map((l): SearchResult => ({
        kind: "lead",
        id: l.id,
        label: l.title,
        detail: l.contact.name + " · " + l.stage.replaceAll("_", " "),
        href: "/leads/" + encodeURIComponent(l.id),
      })),
      ...contacts.map((c): SearchResult => ({
        kind: "contact",
        id: c.id,
        label: c.name,
        detail: c.company?.name ?? "Contact",
        href: "/contacts?record=" + encodeURIComponent(c.id),
      })),
      ...companies.map((c): SearchResult => ({
        kind: "company",
        id: c.id,
        label: c.name,
        detail: c.industry ?? "Company",
        href: "/companies?record=" + encodeURIComponent(c.id),
      })),
      ...notes.map((n): SearchResult => ({
        kind: "note",
        id: n.id,
        label: noteExcerpt(n.body, q),
        detail: n.lead.title,
        href:
          "/leads/" +
          encodeURIComponent(n.leadId) +
          "?note=" +
          encodeURIComponent(n.id) +
          "#note-" +
          encodeURIComponent(n.id),
      })),
    ];
  });
}
