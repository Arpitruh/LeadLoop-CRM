import ScrollRegion from "@/components/scroll-region";
import { notFound } from "next/navigation";
import Link from "next/link";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { hasCapability } from "@/lib/permissions";
import { Avatar, Empty, Heading } from "@/components/ui";
export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; record?: string }>;
}) {
  const c = await requirePageWorkspace();
  if (!hasCapability(c.role, "readAll")) notFound();
  const p = await searchParams,
    q = (p.q ?? "").slice(0, 100),
    page = Math.max(1, Math.min(10000, Math.trunc(Number(p.page) || 1))),
    size = 30;
  const where = {
    businessId: c.businessId,
    ...(typeof p.record === "string" ? { id: p.record.slice(0, 200) } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [contacts, total] = await Promise.all([
    c.db.contact.findMany({
      where,
      include: {
        company: true,
        leads: { where: { deletedAt: null }, select: { id: true, title: true }, take: 1 },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * size,
      take: size,
    }),
    c.db.contact.count({ where }),
  ]);
  return (
    <>
      <Heading title="Contacts" subtitle="People and their linked companies." />
      <form className="flex gap-2 mb-4 max-w-lg">
        <input
          name="q"
          defaultValue={q}
          className="field"
          aria-label="Search contacts"
          placeholder="Search name or email"
        />
        <button className="btn btn-secondary">Search</button>
      </form>
      {p.record && (
        <Link className="btn btn-secondary mb-4" href="/contacts">
          Show all contacts
        </Link>
      )}
      <div className="card overflow-hidden">
        <p className="p-4 muted">{total} contacts</p>
        {contacts.length ? (
          <ScrollRegion label="Contacts">
            <table className="table">
              <thead>
                <tr>
                  <th>Contact</th>
                  <th>Company</th>
                  <th>Email</th>
                  <th>Opportunity</th>
                </tr>
              </thead>
              <tbody>
                {contacts.map((x) => (
                  <tr key={x.id}>
                    <td>
                      <div className="flex items-center gap-2">
                        <Avatar name={x.name} />
                        <span className="font-semibold">{x.name}</span>
                      </div>
                    </td>
                    <td>{x.company?.name ?? "—"}</td>
                    <td>{x.email ?? "—"}</td>
                    <td>
                      {x.leads[0] ? (
                        <Link href={`/leads/${x.leads[0].id}`} className="text-teal-700">
                          {x.leads[0].title}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        ) : (
          <Empty
            title="No contacts found"
            description="Contacts appear when you create new leads."
          />
        )}
        <div className="flex justify-between p-4 border-t border-slate-200">
          {page > 1 ? (
            <Link
              className="btn btn-secondary"
              href={`?q=${encodeURIComponent(q)}&page=${page - 1}`}
            >
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="muted self-center">Page {page}</span>
          {page * size < total ? (
            <Link
              className="btn btn-secondary"
              href={`?q=${encodeURIComponent(q)}&page=${page + 1}`}
            >
              Next
            </Link>
          ) : (
            <span />
          )}
        </div>
      </div>
    </>
  );
}
