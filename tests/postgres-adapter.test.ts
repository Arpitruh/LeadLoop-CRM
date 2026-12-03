import { describe, expect, it, vi } from "vitest";
import { serializeTransaction } from "@/lib/postgres-adapter";
import { postgresUrl } from "@/lib/postgres-url.mjs";

describe("explicit PostgreSQL TLS configuration", () => {
  it.each(["prefer", "require", "verify-ca"])(
    "preserves strict pg TLS semantics for %s",
    (mode) => {
      const original = `postgresql://user:p%40ss@ep-test.neon.tech/db?sslmode=${mode}&channel_binding=require`;
      const url = new URL(postgresUrl(original));
      expect(url.searchParams.get("sslmode")).toBe("verify-full");
      expect(url.searchParams.get("channel_binding")).toBe("require");
      expect(url.password).toBe("p%40ss");
      expect(url.hostname).toBe("ep-test.neon.tech");
    },
  );
  it.each(["", "?sslmode=disable", "?sslmode=verify-full", "?sslmode=require&uselibpqcompat=true"])(
    "does not silently change explicit local or libpq settings: %s",
    (query) => {
      const original = "postgresql://localhost:5432/leadloop" + query;
      expect(postgresUrl(original)).toBe(original);
    },
  );
});

describe("per-transaction query serialization", () => {
  function fixture() {
    let running = 0;
    const order: string[] = [];
    const call = async (name: string) => {
      expect(running).toBe(0);
      running++;
      order.push(name);
      await new Promise((resolve) => setTimeout(resolve, 2));
      running--;
      if (name === "fail") throw new Error("statement failed");
      return 1;
    };
    const tx = {
      provider: "postgres",
      adapterName: "@prisma/adapter-pg",
      options: { usePhantomQuery: false },
      queryRaw: vi.fn(async (query: { sql: string }) => {
        await call(query.sql);
        return { columnNames: [], columnTypes: [], rows: [] };
      }),
      executeRaw: vi.fn(async (query: { sql: string }) => call(query.sql)),
      commit: vi.fn(async () => {
        await call("commit");
      }),
      rollback: vi.fn(async () => {
        await call("rollback");
      }),
      createSavepoint: vi.fn(async (name: string) => {
        await call(name);
      }),
    } as Parameters<typeof serializeTransaction>[0];
    return { tx: serializeTransaction(tx), order };
  }
  const query = (sql: string) => ({ sql, args: [], argTypes: [] });
  it("serializes parallel reads, writes, savepoints and commit without overlap", async () => {
    const { tx, order } = fixture();
    await Promise.all([
      tx.queryRaw(query("read")),
      tx.executeRaw(query("write")),
      tx.createSavepoint!("savepoint"),
      tx.commit(),
    ]);
    expect(order).toEqual(["read", "write", "savepoint", "commit"]);
  });
  it("propagates query errors and still lets rollback complete", async () => {
    const { tx, order } = fixture();
    const failed = tx.executeRaw(query("fail"));
    const rolledBack = tx.rollback();
    await expect(failed).rejects.toThrow("statement failed");
    await rolledBack;
    expect(order).toEqual(["fail", "rollback"]);
  });
});
