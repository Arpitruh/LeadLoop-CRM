import { redirect } from "next/navigation";
import { ApiError } from "@/lib/api-error";
import { requireWorkspace } from "@/lib/tenant";

/** Layouts and pages can render in parallel. Each page must independently
 * redirect on an expected auth failure without logging an uncaught 401.
 * API handlers continue using requireWorkspace and returning HTTP errors. */
export async function requirePageWorkspace() {
  try {
    return await requireWorkspace();
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === "NO_WORKSPACE") redirect("/onboarding");
      if (error.status === 401 || error.status === 403) redirect("/login");
    }
    throw error;
  }
}
