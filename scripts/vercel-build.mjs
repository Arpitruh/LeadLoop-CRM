// Only explicitly approved database branches may be migrated by a Vercel build.
import { execFileSync } from "node:child_process";
const run = (script) => execFileSync("npm", ["run", script], { stdio: "inherit" });
const releaseDb = (mode) =>
  execFileSync(process.execPath, ["scripts/release-db.mjs", mode], { stdio: "inherit" });
if (process.env.VERCEL === "1" && !process.env.VERCEL_ENV)
  throw new Error("Missing Vercel environment");
if (
  process.env.VERCEL_ENV === "production" ||
  (process.env.VERCEL_ENV === "preview" && process.env.LEADLOOP_MIGRATION_HOST)
) {
  releaseDb("preflight");
  run("db:deploy");
  releaseDb("provision");
}
run("build");
