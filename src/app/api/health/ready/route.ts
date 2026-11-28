import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {tenantRlsReady} from "@/lib/tenant-db";

export const dynamic = "force-dynamic";

/**
 * Readiness must include the actual CRM schema. SELECT 1 alone passes when
 * Neon is reachable but the application's initial migration never ran.
 *
 * Deliberately avoid revealing connection strings, schema details or secrets
 * through a public health endpoint.
 */
export async function GET() {
  try {
    const rows = await prisma.$queryRaw<Array<{ schema_ready: boolean }>>`
      SELECT
        to_regclass('public."Business"') IS NOT NULL
        AND to_regclass('public."Lead"') IS NOT NULL
        AND to_regclass('public."user"') IS NOT NULL
        AND to_regclass('public."AutomationRun"') IS NOT NULL
        AND to_regclass('public."SalesDocument"') IS NOT NULL
        AND to_regclass('public."Communication"') IS NOT NULL
        AND to_regclass('public."WorkspaceSubscription"') IS NOT NULL
        AND to_regclass('public."RateBucket"') IS NOT NULL
        AND to_regclass('public."WorkspaceApiKey"') IS NOT NULL
        AND to_regclass('public."WorkspaceCustomRole"') IS NOT NULL
        AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='Communication' AND column_name='providerMessageId')
        AND EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = '_prisma_migrations'
        ) AS schema_ready
    `;
    if (!rows[0]?.schema_ready || !await tenantRlsReady()) throw new Error("LeadLoop schema or RLS not installed");
    return NextResponse.json({ status: "ready" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
