import CustomRolePanel from "@/components/custom-role-panel";
import { notFound } from "next/navigation";
import { isDemoUser } from "@/lib/demo";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { Heading } from "@/components/ui";
import TeamPanel from "@/components/team-panel";
export default async function TeamPage() {
  const c = await requirePageWorkspace();
  if (c.role !== "OWNER") notFound();
  const [members, invitations, customRoles] = await Promise.all([
    c.db.membership.findMany({
      where: { businessId: c.businessId },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }),
    c.db.invitation.findMany({
      where: { businessId: c.businessId },
      select: { id: true, invitedEmail: true, acceptedAt: true, expiresAt: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    c.db.workspaceCustomRole.findMany({
      where: { businessId: c.businessId },
      include: { _count: { select: { members: true } } },
      orderBy: { name: "asc" },
    }),
  ]);
  return (
    <>
      <Heading
        title="Team & invitations"
        subtitle="Keep your team in sync, without mixing access across businesses."
      />
      <CustomRolePanel roles={customRoles} demo={isDemoUser(c.user.id)} />
      <TeamPanel
        customRoles={customRoles}
        members={members}
        invitations={invitations}
        selfId={c.user.id}
        demo={isDemoUser(c.user.id)}
      />
    </>
  );
}
