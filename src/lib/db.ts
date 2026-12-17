/**
 * Database access. One small interface, two backends:
 *
 *  - DATABASE_URL set   → node-postgres pool (Supabase: use the pooler's
 *                          transaction-mode connection string, port 6543).
 *  - DATABASE_URL unset → PGlite, an embedded Postgres, with the repo's
 *                          migrations applied on first use. Zero-config local
 *                          dev runs the exact same SQL as production.
 *                          Set PGLITE_DIR to keep data between restarts.
 */

import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
}

export interface Database extends Queryable {
  /** Runs fn in a transaction; rolls back if it throws. */
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
}

async function createPgDatabase(connectionString: string): Promise<Database> {
  const { Pool } = await import("pg");
  if (!process.env.DATABASE_CA_CERT && process.env.DATABASE_SSL !== "disable") {
    console.warn(
      "[db] DATABASE_CA_CERT is not set: the connection is encrypted but the server certificate is not verified.",
    );
  }
  const pool = new Pool({
    connectionString,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    // Supabase requires TLS; its pooler presents a certificate signed by
    // Supabase's own CA. Set DATABASE_CA_CERT to that PEM to verify it.
    ssl: process.env.DATABASE_SSL === "disable"
      ? false
      : process.env.DATABASE_CA_CERT
        ? { ca: process.env.DATABASE_CA_CERT }
        : { rejectUnauthorized: false },
  });
  return {
    async query<T>(text: string, params: unknown[] = []) {
      const res = await pool.query(text, params);
      return res.rows as T[];
    },
    async tx<T>(fn: (q: Queryable) => Promise<T>) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const result = await fn({
          async query<R>(text: string, params: unknown[] = []) {
            const res = await client.query(text, params);
            return res.rows as R[];
          },
        });
        await client.query("commit");
        return result;
      } catch (err) {
        await client.query("rollback").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

const MIGRATIONS_DIR = path.join(process.cwd(), "supabase", "migrations");

async function createPgliteDatabase(): Promise<Database> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite(process.env.PGLITE_DIR);

  await pg.exec("create table if not exists _local_migrations (name text primary key)");
  const applied = new Set(
    (await pg.query<{ name: string }>("select name from _local_migrations")).rows.map((r) => r.name),
  );
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
    if (sql.startsWith("-- supabase-only")) continue;
    await pg.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query("insert into _local_migrations (name) values ($1)", [file]);
    });
  }

  // PGlite is single-connection: serialise transactions so two concurrent
  // requests can't interleave statements inside one another's transaction.
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.then(fn, fn);
    chain = next.catch(() => {});
    return next;
  };

  return {
    query<T>(text: string, params: unknown[] = []) {
      return serial(async () => (await pg.query<T>(text, params)).rows);
    },
    tx<T>(fn: (q: Queryable) => Promise<T>) {
      return serial(() =>
        pg.transaction(async (t) =>
          fn({
            async query<R>(text: string, params: unknown[] = []) {
              return (await t.query<R>(text, params)).rows;
            },
          }),
        ),
      );
    },
  };
}

const g = globalThis as unknown as { __pxxDatabase?: Promise<Database> };

/** Shared across dev-server reloads, like the old in-memory store. */
export function getDb(): Promise<Database> {
  if (!g.__pxxDatabase) {
    const url = process.env.DATABASE_URL;
    g.__pxxDatabase = (url ? createPgDatabase(url) : createPgliteDatabase()).catch((err) => {
      g.__pxxDatabase = undefined; // let the next request retry
      throw err;
    });
  }
  return g.__pxxDatabase;
}
