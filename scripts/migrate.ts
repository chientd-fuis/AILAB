/**
 * Chạy migration và nạp dữ liệu mặc định.
 *   npm run db:migrate
 * Dùng DATABASE_URL_UNPOOLED (nếu có) hoặc DATABASE_URL. Hỗ trợ cả "pglite:<thư mục>".
 */
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { DEFAULT_PRICES, DEFAULT_LIMITS, DEFAULT_OWNER_NAME } from "../lib/defaults";
import { hashPassword, passwordProblem } from "../lib/password";

function loadEnv(file: string) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv(".env.local");
loadEnv(".env");

/**
 * Tạo sẵn tài khoản chủ từ OWNER_EMAIL + OWNER_PASSWORD. Mật khẩu đang có không bị ghi đè,
 * trừ khi đặt OWNER_PASSWORD_RESET=1 (quên mật khẩu và mất cả mã khôi phục).
 */
async function seedOwner(db: any, url: string) {
  const password = process.env.OWNER_PASSWORD;
  if (!password) return console.log("• Không có OWNER_PASSWORD: bỏ qua bước tạo tài khoản chủ.");
  const email = (process.env.OWNER_EMAIL || "").trim().toLowerCase();
  if (!email) throw new Error("Thiếu OWNER_EMAIL");
  // .env.local của bản chạy thử dùng owner@ailab.local: tránh tạo nhầm tài khoản đó trên database thật
  if (!url.startsWith("pglite:") && email.endsWith(".local")) throw new Error(`OWNER_EMAIL đang là ${email} (của bản chạy thử). Hãy đặt email thật của bạn.`);
  const bad = passwordProblem(password);
  if (bad) throw new Error(`OWNER_PASSWORD: ${bad}`);
  const { users, sessions } = await import("../lib/db/schema");
  const { eq } = await import("drizzle-orm");
  const [owner] = await db.select().from(users).where(eq(users.role, "owner")).limit(1);
  if (!owner) {
    await db.insert(users).values({ email, name: process.env.OWNER_NAME || DEFAULT_OWNER_NAME, role: "owner", passwordHash: await hashPassword(password) });
    return console.log(`✔ Đã tạo tài khoản chủ: ${email}`);
  }
  if (owner.passwordHash && process.env.OWNER_PASSWORD_RESET !== "1") return console.log(`• Tài khoản chủ đã có (${owner.email}), giữ nguyên mật khẩu.`);
  await db.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, owner.id));
  await db.delete(sessions).where(eq(sessions.userId, owner.id));
  console.log(`✔ Đã đặt mật khẩu cho tài khoản chủ: ${owner.email}`);
}

/** Tài khoản tạo từ bản cũ có tên chung chung "Chủ workspace": đổi sang tên thật. Tên khác thì giữ, trừ khi đặt OWNER_NAME. */
async function renameOwner(db: any) {
  const { users } = await import("../lib/db/schema");
  const { and, eq } = await import("drizzle-orm");
  const name = process.env.OWNER_NAME || DEFAULT_OWNER_NAME;
  const rows = await db.update(users).set({ name })
    .where(process.env.OWNER_NAME ? eq(users.role, "owner") : and(eq(users.role, "owner"), eq(users.name, "Chủ workspace")))
    .returning({ id: users.id });
  if (rows.length) console.log(`✔ Tên chủ workspace: ${name}`);
}

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("Thiếu DATABASE_URL");

  let db: any;
  let close: () => Promise<void>;
  if (url.startsWith("pglite:")) {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    // PGlite chỉ tạo thư mục cuối, không tạo thư mục cha (.data)
    mkdirSync(url.slice(7), { recursive: true });
    const client = new PGlite(url.slice(7));
    db = drizzle(client);
    await migrate(db, { migrationsFolder: "./drizzle" });
    close = () => client.close();
  } else {
    const postgres = (await import("postgres")).default;
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    const client = postgres(url, { max: 1, ssl: url.includes("localhost") ? false : "require" });
    db = drizzle(client);
    await migrate(db, { migrationsFolder: "./drizzle" });
    close = () => client.end();
  }

  const { modelPrices, settings } = await import("../lib/db/schema");
  for (const p of DEFAULT_PRICES) {
    await db.insert(modelPrices).values(p).onConflictDoNothing();
  }
  await db.insert(settings).values({ key: "limits", value: DEFAULT_LIMITS }).onConflictDoNothing();

  // GĐ2: skill và mẫu mặc định
  const { aiSkills, aiSkillVersions, creatorTemplates } = await import("../lib/db/schema");
  const { SEED_SKILLS, SEED_TEMPLATES } = await import("../lib/creator/seed");
  const { eq } = await import("drizzle-orm");
  for (const s of SEED_SKILLS) {
    const [row] = await db.insert(aiSkills).values(s).onConflictDoNothing().returning();
    if (row) await db.insert(aiSkillVersions).values({ skillId: row.id, version: 1, instructions: row.instructions, lessons: [], examples: [], note: "Bản mặc định" });
  }
  const existing = await db.select({ id: creatorTemplates.id }).from(creatorTemplates).limit(1);
  if (!existing.length) {
    for (const t of SEED_TEMPLATES) {
      const { skillSlug, ...rest } = t;
      const [skill] = await db.select({ id: aiSkills.id }).from(aiSkills).where(eq(aiSkills.slug, skillSlug));
      await db.insert(creatorTemplates).values({ ...rest, skillId: skill?.id ?? null });
    }
  }

  await seedOwner(db, url);
  await renameOwner(db);

  await close();
  console.log("✔ Migration xong, đã nạp giá model, giới hạn, skill và mẫu mặc định.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
