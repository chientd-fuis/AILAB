import "server-only";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * DATABASE_URL:
 *  - postgresql://...neon.tech... → Neon qua HTTP (@neondatabase/serverless)
 *  - postgresql://... khác (hoặc DB_DRIVER=tcp) → postgres.js
 *  - pglite:<thư mục>  → Postgres nhúng (PGlite), chỉ để chạy thử trên máy
 */
type DB = ReturnType<typeof drizzlePg<typeof schema>>;

const g = globalThis as unknown as { __ailabDb?: DB };

function create(): DB {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Thiếu DATABASE_URL");
  if (url.startsWith("pglite:")) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PGlite } = require("@electric-sql/pglite");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { drizzle } = require("drizzle-orm/pglite");
    const dir = url.slice("pglite:".length);
    // PGlite chỉ tạo thư mục cuối, không tạo thư mục cha (.data)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("node:fs").mkdirSync(dir, { recursive: true });
    return drizzle(new PGlite(dir), { schema }) as DB;
  }
  // Neon: gọi qua HTTP (fetch), không phải mở TCP + TLS mỗi lần hàm serverless khởi động lại.
  // Driver này không có transaction tương tác (db.transaction): đừng dùng; đặt DB_DRIVER=tcp để quay về postgres.js.
  if (/\.neon\.tech\b/.test(url) && process.env.DB_DRIVER !== "tcp") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { neon } = require("@neondatabase/serverless");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { drizzle } = require("drizzle-orm/neon-http");
    return drizzle(neon(url), { schema }) as DB;
  }
  // Neon pooler (pgbouncer transaction mode) không hỗ trợ prepared statements
  const client = postgres(url, { prepare: false, max: 5, ssl: url.includes("localhost") ? false : "require" });
  return drizzlePg(client, { schema });
}

// Khởi tạo khi dùng lần đầu, để build không cần DATABASE_URL.
export const db: DB = new Proxy({} as DB, {
  get(_t, prop) {
    const real = (g.__ailabDb ??= create());
    const v = Reflect.get(real as object, prop);
    return typeof v === "function" ? v.bind(real) : v;
  },
});
export { schema };
