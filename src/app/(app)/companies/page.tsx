import ScrollRegion from "@/components/scroll-region";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { hasCapability } from "@/lib/permissions";
import { Empty, Heading } from "@/components/ui";
export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; record?: string }>;
}) {
  const c = await requirePageWorkspace();
  if (!hasCapability(c.role, "readAll")) notFound();
  const p = await searchParams;
  const q = (p.q ?? "").slice(0, 100);
  const companies = await c.db.company.findMany({
    where: {
      businessId: c.businessId,
      ...(typeof p.record === "string" ? { id: p.record.slice(0, 200) } : {}),
      ...(q ? { name: { contains: q, mode: "insensitive" as const } } : {}),
    },
    include: { _count: { select: { contacts: true } } },
    orderBy: { name: "asc" },
    take: 200,
  });
  return (
    <>
      <Heading title="Companies" subtitle="Organizations and the people you work with." />
      <form className="flex gap-2 mb-4 max-w-lg">
        <input
          name="q"
          defaultValue={q}
          className="field"
          aria-label="Search companies"
          placeholder="Search companies"
        />
        <button className="btn btn-secondary">Search</button>
      </form>
      {p.record && (
        <Link className="btn btn-secondary mb-4" href="/companies">
          Show all companies
        </Link>
      )}
      <div className="card overflow-hidden">
        <p className="p-4 muted">{companies.length} companies</p>
        {companies.length ? (
          <ScrollRegion label="Companies">
            <table className="table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Industry</th>
                  <th>Website</th>
                  <th>Contacts</th>
                </tr>
              </thead>
              <tbody>
                {companies.map((x) => (
                  <tr key={x.id}>
                    <td>
                      <span className="flex items-center gap-3 font-semibold">
                        <span className="pill bg-teal-50 text-teal-700">
                          <Building2 size={17} />
                        </span>
                        {x.name}
                      </span>
                    </td>
                    <td>{x.industry ?? "—"}</td>
                    <td className="muted">{x.website ?? "—"}</td>
                    <td>{x._count.contacts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        ) : (
          <Empty
            title="No companies found"
            description="Sample companies are available in the demo workspace."
          />
        )}
      </div>
    </>
  );
}
