import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
const { requireWorkspace, redirect } = vi.hoisted(() => ({
  requireWorkspace: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error("redirect:" + path);
  }),
}));
vi.mock("@/lib/tenant", () => ({ requireWorkspace }));
vi.mock("next/navigation", () => ({ redirect }));
import { requirePageWorkspace } from "@/lib/page-workspace";

describe("page render auth guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it.each([
    [401, "UNAUTHENTICATED", "/login"],
    [403, "UNVERIFIED", "/login"],
    [403, "NO_WORKSPACE", "/onboarding"],
  ] as const)(
    "redirects expected %s %s without swallowing control flow",
    async (status, code, path) => {
      requireWorkspace.mockRejectedValue(new ApiError(status, code, code));
      await expect(requirePageWorkspace()).rejects.toThrow("redirect:" + path);
      expect(redirect).toHaveBeenCalledWith(path);
    },
  );
  it("passes legitimate workspace through", async () => {
    const workspace = { businessId: "demo" };
    requireWorkspace.mockResolvedValue(workspace);
    await expect(requirePageWorkspace()).resolves.toBe(workspace);
    expect(redirect).not.toHaveBeenCalled();
  });
  it("propagates real outages and rate limits", async () => {
    for (const error of [new Error("DB down"), new ApiError(429, "RATE_LIMITED", "Wait")]) {
      requireWorkspace.mockRejectedValue(error);
      await expect(requirePageWorkspace()).rejects.toBe(error);
    }
    expect(redirect).not.toHaveBeenCalled();
  });
});
