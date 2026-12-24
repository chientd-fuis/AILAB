/**
 * Nạp một gói AI (thư mục kiểu Claude Skill) thành business trong AI Creator.
 *
 *   npx tsx scripts/import-business.ts <thư mục gói> --name "Tiệm Bơ Sầu" [tuỳ chọn]
 *
 * Thư mục gói: SYSTEM_PROMPT.md (bắt buộc), SKILL.md, references/*.md, examples/*.md.
 * Tuỳ chọn:
 *   --slug <slug>          mã business (mặc định lấy theo tên). Chạy lại cùng slug = cập nhật.
 *   --default              đặt làm business chính
 *   --color <#rrggbb>      màu nhận diện
 *   --description "<...>"  mô tả ngắn
 *   --focus "<...>"        dòng nhấn mạnh business này đặt trước system prompt (khi gói dùng chung cho nhiều thương hiệu)
 *   --use a,b,c            tên file tài liệu (không đuôi .md) bật sẵn cho AI dùng; mặc định: brand-story,product-catalog,marketing-playbook,sample-facebook-post
 * Dùng DATABASE_URL_UNPOOLED (nếu có) hoặc DATABASE_URL trong .env.local, giống npm run db:migrate.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

function loadEnv(file: string) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv(".env.local");
loadEnv(".env");

const argv = process.argv.slice(2);
const dir = argv[0] && !argv[0].startsWith("--") ? argv[0] : undefined; // thư mục gói luôn là tham số đầu tiên
const opt = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
const flag = (k: string) => argv.includes(`--${k}`);

const slugify = (s: string) =>
  s.replace(/[đĐ]/g, "d").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const read = (p: string) => readFileSync(p, "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
const titleOf = (body: string, fallback: string) => body.match(/^#\s+(.+)$/m)?.[1].trim().slice(0, 100) ?? fallback;

async function main() {
  const name = opt("name");
  if (!dir || !name) throw new Error('Cách dùng: npx tsx scripts/import-business.ts <thư mục gói> --name "Tên business" [--default] [--color #22c55e] [--focus "..."]');
  if (!existsSync(join(dir, "SYSTEM_PROMPT.md"))) throw new Error(`Không thấy ${join(dir, "SYSTEM_PROMPT.md")}`);
  const slug = opt("slug") ?? slugify(name);
  const use = new Set((opt("use") ?? "brand-story,product-catalog,marketing-playbook,sample-facebook-post").split(",").map((s) => s.trim()).filter(Boolean));

  const focus = opt("focus");
  const systemPrompt = (focus ? `${focus.trim()}\n\n` : "") + read(join(dir, "SYSTEM_PROMPT.md"));

  type Doc = { key: string; title: string; body: string; use: boolean };
  const docs: Doc[] = [];
  for (const sub of ["references", "examples"]) {
    const d = join(dir, sub);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d).filter((x) => x.endsWith(".md")).sort()) {
      const key = basename(f, ".md");
      const body = read(join(d, f));
      docs.push({ key, title: titleOf(body, key), body, use: use.has(key) });
    }
  }
  if (existsSync(join(dir, "SKILL.md"))) {
    const body = read(join(dir, "SKILL.md")).replace(/^---[\s\S]*?---\n*/, "");
    docs.push({ key: "skill-day-du", title: "Skill đầy đủ (SKILL.md)", body, use: use.has("skill-day-du") || use.has("SKILL") });
  }

  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("Thiếu DATABASE_URL");
  const { businesses } = await import("../lib/db/schema");
  const { eq } = await import("drizzle-orm");
  let db: any;
  let close: () => Promise<void>;
  if (url.startsWith("pglite:")) {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    mkdirSync(url.slice(7), { recursive: true });
    const client = new PGlite(url.slice(7));
    db = drizzle(client);
    close = () => client.close();
  } else {
    const postgres = (await import("postgres")).default;
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const client = postgres(url, { max: 1, ssl: url.includes("localhost") ? false : "require" });
    db = drizzle(client);
    close = () => client.end();
  }

  const values = {
    name,
    systemPrompt,
    docs,
    ...(opt("color") ? { color: opt("color")! } : {}),
    ...(opt("description") !== undefined ? { description: opt("description")! } : {}),
    archived: false,
    updatedAt: new Date(),
  };
  const [cur] = await db.select().from(businesses).where(eq(businesses.slug, slug));
  let id: string;
  if (cur) {
    await db.update(businesses).set(values).where(eq(businesses.id, cur.id));
    id = cur.id;
    console.log(`Đã cập nhật business "${name}" (${slug}).`);
  } else {
    const all = await db.select({ id: businesses.id }).from(businesses);
    const [row] = await db.insert(businesses).values({ ...values, slug, sortOrder: all.length }).returning();
    id = row.id;
    console.log(`Đã tạo business "${name}" (${slug}).`);
  }
  if (flag("default")) {
    await db.update(businesses).set({ isDefault: false }).where(eq(businesses.isDefault, true));
    await db.update(businesses).set({ isDefault: true }).where(eq(businesses.id, id));
    console.log("→ Đặt làm business chính.");
  }
  console.log(`System prompt: ${systemPrompt.length} ký tự. Tài liệu: ${docs.length} (${docs.filter((d) => d.use).map((d) => d.key).join(", ") || "không bật cái nào"} đang bật).`);
  await close();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
