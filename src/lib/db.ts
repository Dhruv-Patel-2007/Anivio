import postgres from "postgres";
import { Resolver } from "node:dns/promises";
import { createConnection } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { ltree } from "@electric-sql/pglite/contrib/ltree";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { migrations, seed } from "../../scripts/seed.mjs";
// Opt in only for a local session where the OS resolver refuses Neon.
const localResolver =
  process.env.NODE_ENV === "development" && process.env.ANIVIO_NEON_DNS;
function connect(url: string) {
  const endpoint = new URL(url);
  if (!localResolver || !endpoint.hostname.endsWith(".neon.tech"))
    return postgres(url, { prepare: false });
  const resolver = new Resolver({ timeout: 3500, tries: 2 });
  resolver.setServers([localResolver]);
  endpoint.searchParams.set("sslmode", "verify-full");
  return postgres(endpoint.href, {
    prepare: false,
    ssl: "verify-full",
    connect_timeout: 15,
    socket: async () => {
      const [address] = await resolver.resolve4(endpoint.hostname);
      // The driver retains the original hostname for SNI and TLS verification.
      return new Promise<postgres.SocketLike>((resolve, reject) => {
        const socket = createConnection({
          host: address,
          port: Number(endpoint.port || 5432),
        });
        socket.once("error", reject);
        // Socket.end has separate overloads for no data and a byte buffer.
        socket.once("connect", () =>
          resolve(socket as unknown as postgres.SocketLike),
        );
      });
    },
  });
}
export const remote = process.env.DATABASE_URL
  ? connect(process.env.DATABASE_URL)
  : null;
export const demo = !remote && process.env.NODE_ENV === "development";
export type Row = Record<string, any>;
export type Query = (sql: string, ...args: any[]) => Promise<Row[]>;
async function init() {
  if (!demo) throw Error("Configure DATABASE_URL");
  const db = new PGlite({ extensions: { ltree, pg_trgm, citext } });
  for (const [, sql] of migrations()) await db.exec(sql);
  await db.exec(seed());
  return db;
}
const globalDb = globalThis as typeof globalThis & {
  localPg?: Promise<PGlite>;
};
const local = () => (globalDb.localPg ??= init());
export const q: Query = async (sql, ...args) =>
  remote
    ? await remote.unsafe(sql, args)
    : (await (await local()).query<Row>(sql, args)).rows;
export async function atomic(fn: (query: Query) => Promise<void>) {
  if (remote)
    await remote.begin(async (t) =>
      fn(async (s, ...a) => await t.unsafe(s, a)),
    );
  else
    await (
      await local()
    ).transaction((t) =>
      fn(async (s, ...a) => (await t.query<Row>(s, a)).rows),
    );
}
