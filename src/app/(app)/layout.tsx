import { resolveRole } from "@/lib/permissions";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getCurrentUser, getWorkspaceMemberships } from "@/lib/tenant";
import { isDemoUser } from "@/lib/demo";
import { ApiError } from "@/lib/http";
import AppShell from "@/components/app-shell";
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  let user;
  try {
    user = await getCurrentUser();
  } catch (error) {
    // Authentication failures should lead to sign-in; database or service
    // outages must surface as errors rather than an endless login redirect.
    if (error instanceof ApiError && [401, 403].includes(error.status)) redirect("/login");
    throw error;
  }
  const spaces = await getWorkspaceMemberships(user.id);
  if (!spaces.length) redirect("/onboarding");
  const selected = (await cookies()).get("ll_workspace")?.value;
  const active = spaces.find((s) => s.businessId === selected) || spaces[0];
  return (
    <AppShell
      user={{ name: user.name, email: user.email }}
      userId={user.id}
      spaces={spaces.map((s) => ({
        businessId: s.businessId,
        role: resolveRole(s),
        business: s.business,
      }))}
      activeId={active.businessId}
      role={resolveRole(active)}
      demo={isDemoUser(user.id)}
    >
      {children}
    </AppShell>
  );
}
