import { describe, expect, it } from "vitest";
// @ts-expect-error JS release helper has no declaration file
import { releaseDatabaseConfig } from "../scripts/release-db.mjs";
const password = "a".repeat(40);
const baseline = {
  VERCEL_ENV: "production",
  LEADLOOP_MIGRATION_HOST: "ep-test.neon.tech",
  DATABASE_URL: "postgresql://owner:pass@ep-test-pooler.neon.tech/neondb",
  DIRECT_URL: "postgresql://owner:pass@ep-test.neon.tech/neondb",
  TENANT_DATABASE_URL: `postgresql://leadloop_request:${password}@ep-test-pooler.neon.tech/neondb`,
};
describe("release database guard", () => {
  it("accepts matching approved endpoints and separate login", () =>
    expect(releaseDatabaseConfig(baseline).tenant.username).toBe("leadloop_request"));
  it("rejects missing dedicated credential", () =>
    expect(() => releaseDatabaseConfig({ ...baseline, TENANT_DATABASE_URL: "" })).toThrow());
  it("rejects different database or branch", () =>
    expect(() =>
      releaseDatabaseConfig({
        ...baseline,
        TENANT_DATABASE_URL: baseline.TENANT_DATABASE_URL.replace("ep-test", "ep-other"),
      }),
    ).toThrow());
  it("rejects pooled migration endpoint", () =>
    expect(() =>
      releaseDatabaseConfig({
        ...baseline,
        DIRECT_URL: baseline.DATABASE_URL,
        LEADLOOP_MIGRATION_HOST: "ep-test-pooler.neon.tech",
      }),
    ).toThrow());
  it("rejects production endpoint in preview", () =>
    expect(() =>
      releaseDatabaseConfig({
        ...baseline,
        VERCEL_ENV: "preview",
        LEADLOOP_PRODUCTION_DB_HOST: "ep-test.neon.tech",
      }),
    ).toThrow());
  it("accepts approved separate preview", () =>
    expect(
      releaseDatabaseConfig({
        ...baseline,
        VERCEL_ENV: "preview",
        LEADLOOP_PRODUCTION_DB_HOST: "ep-prod.neon.tech",
      }).direct.hostname,
    ).toBe("ep-test.neon.tech"));
});
