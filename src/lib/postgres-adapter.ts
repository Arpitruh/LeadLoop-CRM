import { PrismaPg } from "@prisma/adapter-pg";
import { postgresUrl } from "./postgres-url.mjs";

type Adapter = Awaited<ReturnType<PrismaPg["connect"]>>;
type Transaction = Awaited<ReturnType<Adapter["startTransaction"]>>;

/** Prisma can run multiple relation queries concurrently even for a single
 * operation. pg 9 will reject overlapping queries on a checked-out client.
 * Serialize the wire operations per transaction (not the pool), keeping the
 * tenant role, query order, failure and transaction lifecycle unchanged. */
export function serializeTransaction(tx: Transaction): Transaction {
  let tail: Promise<unknown> = Promise.resolve();
  function enqueue<T>(run: () => Promise<T>): Promise<T> {
    const result = tail.then(run);
    // A failed statement must still be reported to its caller, but rollback
    // and savepoint recovery must remain possible.
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  return {
    provider: tx.provider,
    adapterName: tx.adapterName,
    options: tx.options,
    queryRaw: (query) => enqueue(() => tx.queryRaw(query)),
    executeRaw: (query) => enqueue(() => tx.executeRaw(query)),
    commit: () => enqueue(() => tx.commit()),
    rollback: () => enqueue(() => tx.rollback()),
    ...(tx.createSavepoint
      ? { createSavepoint: (name: string) => enqueue(() => tx.createSavepoint!(name)) }
      : {}),
    ...(tx.rollbackToSavepoint
      ? { rollbackToSavepoint: (name: string) => enqueue(() => tx.rollbackToSavepoint!(name)) }
      : {}),
    ...(tx.releaseSavepoint
      ? { releaseSavepoint: (name: string) => enqueue(() => tx.releaseSavepoint!(name)) }
      : {}),
  };
}

export class SerialPrismaPg extends PrismaPg {
  constructor(connectionString: string) {
    super({ connectionString: postgresUrl(connectionString) });
  }

  override async connect(): Promise<Adapter> {
    const adapter = await super.connect();
    const start = adapter.startTransaction.bind(adapter);
    adapter.startTransaction = async (isolation) => serializeTransaction(await start(isolation));
    return adapter;
  }
}
