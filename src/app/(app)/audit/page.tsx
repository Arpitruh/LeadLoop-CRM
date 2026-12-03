import ScrollRegion from "@/components/scroll-region";
import DeveloperKeys from "@/components/developer-keys";
import { isDemoUser } from "@/lib/demo";
import { notFound } from "next/navigation";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { hasCapability } from "@/lib/permissions";
import { Heading } from "@/components/ui";
export default async function Page() {
  const c = await requirePageWorkspace();
  if (!hasCapability(c.role, "manageTeam")) notFound();
  const keys = await c.db.workspaceApiKey.findMany({
    where: { businessId: c.businessId },
    select: { id: true, name: true, prefix: true, expiresAt: true, revokedAt: true },
    orderBy: { createdAt: "desc" },
  });
  const rows = await c.db.workspaceAudit.findMany({
    where: { businessId: c.businessId },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return (
    <>
      <Heading
        title="Workspace audit log"
        subtitle="Review administrative actions in your business."
      />
      <section className="card">
        <ScrollRegion label="Audit log">
          <table className="table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Actor</th>
                <th>Target</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="font-semibold">{r.action}</td>
                  <td>{r.actorId ?? "System"}</td>
                  <td>{r.target ?? "—"}</td>
                  <td>{r.createdAt.toISOString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
        {!rows.length && (
          <p className="muted text-sm p-6">No administrative changes recorded yet.</p>
        )}
      </section>
      <DeveloperKeys
        demo={isDemoUser(c.user.id)}
        keys={keys.map((k) => ({
          ...k,
          expiresAt: k.expiresAt.toISOString(),
          revokedAt: k.revokedAt?.toISOString() ?? null,
        }))}
      />
    </>
  );
}
