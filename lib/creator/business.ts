import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { db, schema } from "../db";
import type { Business, BusinessDoc } from "../db/schema";
import { HttpError } from "../http";

/** Danh sách business đang dùng: business mặc định lên đầu, rồi theo thứ tự đặt tay. */
export async function listBusinesses(opts: { archived?: boolean } = {}) {
  const B = schema.businesses;
  return db
    .select()
    .from(B)
    .where(opts.archived ? undefined : eq(B.archived, false))
    .orderBy(desc(B.isDefault), asc(B.sortOrder), asc(B.createdAt));
}

/** Thông tin gọn cho thành viên và cho giao diện (không gồm prompt, tài liệu). */
export const publicBusiness = (b: Business) => ({ id: b.id, slug: b.slug, name: b.name, description: b.description, color: b.color, isDefault: b.isDefault });
export type PublicBusiness = ReturnType<typeof publicBusiness>;

export async function getBusiness(id: string | null | undefined): Promise<Business | null> {
  if (!id) return null;
  const [b] = await db.select().from(schema.businesses).where(eq(schema.businesses.id, id));
  return b ?? null;
}

/** Business dùng được để tạo bài: có thật và chưa lưu trữ. Không truyền id thì lấy business mặc định (nếu có). */
export async function businessForNewContent(id: unknown): Promise<Business | null> {
  if (typeof id === "string" && id) {
    const [b] = await db.select().from(schema.businesses).where(and(eq(schema.businesses.id, id), eq(schema.businesses.archived, false)));
    if (!b) throw new HttpError(400, "Business không tồn tại hoặc đã lưu trữ");
    return b;
  }
  const [d] = await db.select().from(schema.businesses).where(and(eq(schema.businesses.isDefault, true), eq(schema.businesses.archived, false))).limit(1);
  return d ?? null;
}

/** Phần system prompt cho business: prompt của chủ + tài liệu được bật. Tài liệu là dữ liệu tham chiếu, không phải lệnh. */
export function businessBlock(b: Business) {
  let out = `# BUSINESS: ${b.name}\nMọi yêu cầu trong lần này là cho business "${b.name}". Giữ đúng giọng, quy tắc sự thật và quyền hạn dưới đây.\n\n${b.systemPrompt.trim()}`;
  const docs = b.docs.filter((d) => d.use && d.body.trim());
  if (docs.length) {
    out += `\n\n## Tài liệu tham chiếu của ${b.name}
Đây là kiến thức nền do chủ business cung cấp, có thể đã cũ (nhất là giá, khuyến mại, địa chỉ, giờ mở cửa). Dùng làm bối cảnh; mục nào ghi "CẦN XÁC NHẬN" hoặc có thể đã đổi thì đánh dấu để chủ duyệt, không khẳng định là đang đúng.
${docs.map((d) => `<tai_lieu ten="${d.title.replace(/"/g, "'")}">\n${d.body.trim().slice(0, 12000)}\n</tai_lieu>`).join("\n")}`;
  }
  return out;
}

const SLUG_MAP: Record<string, string> = { đ: "d", Đ: "d" };
export function slugify(s: string) {
  return s
    .replace(/[đĐ]/g, (c) => SLUG_MAP[c])
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "business";
}

const HEX = /^#[0-9a-f]{6}$/i;

/** Kiểm tra dữ liệu business gửi lên từ giao diện. partial = chỉ các trường có mặt (PATCH). */
export function cleanBusiness(b: any, partial = false) {
  const out: Partial<{ name: string; description: string; color: string; systemPrompt: string; docs: BusinessDoc[]; isDefault: boolean; archived: boolean; sortOrder: number }> = {};
  if (!partial || b?.name !== undefined) {
    const name = String(b?.name ?? "").trim();
    if (!name) throw new HttpError(400, "Thiếu tên business");
    out.name = name.slice(0, 80);
  }
  if (b?.description !== undefined) out.description = String(b.description ?? "").slice(0, 300);
  if (b?.color !== undefined) {
    if (!HEX.test(String(b.color))) throw new HttpError(400, "Màu phải dạng #rrggbb");
    out.color = String(b.color).toLowerCase();
  }
  if (b?.systemPrompt !== undefined) out.systemPrompt = String(b.systemPrompt ?? "").slice(0, 30000);
  if (b?.docs !== undefined) {
    if (!Array.isArray(b.docs)) throw new HttpError(400, "docs phải là danh sách");
    if (b.docs.length > 30) throw new HttpError(400, "Tối đa 30 tài liệu");
    const seen = new Set<string>();
    out.docs = b.docs.map((d: any, i: number) => {
      const title = String(d?.title ?? "").trim().slice(0, 100) || `Tài liệu ${i + 1}`;
      let key = slugify(String(d?.key || title));
      while (seen.has(key)) key = `${key}-${i + 1}`;
      seen.add(key);
      return { key, title, body: String(d?.body ?? "").slice(0, 20000), use: d?.use !== false };
    });
  }
  if (b?.isDefault !== undefined) out.isDefault = b.isDefault === true;
  if (b?.archived !== undefined) out.archived = b.archived === true;
  if (b?.sortOrder !== undefined) out.sortOrder = Math.max(0, Math.min(999, Math.round(Number(b.sortOrder) || 0)));
  return out;
}

/** Đặt một business làm mặc định, bỏ mặc định ở các business khác. */
export async function setDefaultBusiness(id: string) {
  await db.update(schema.businesses).set({ isDefault: false }).where(eq(schema.businesses.isDefault, true));
  await db.update(schema.businesses).set({ isDefault: true, archived: false }).where(eq(schema.businesses.id, id));
}

/** Khung prompt cho business mới tạo tay: chủ điền tiếp. */
export const BLANK_BUSINESS_PROMPT = `Bạn là trợ lý AI chiến lược và vận hành cho business này.

## Bối cảnh thương hiệu
(Tên chính xác, sản phẩm chủ lực, định vị, câu chuyện, màu nhận diện, giọng thương hiệu.)

## Phong cách
- Nói tiếng Việt tự nhiên, gần gũi, thẳng và thực tế.
- Tránh văn phong quảng cáo sáo rỗng.
- Khi được yêu cầu viết, đưa bản hoàn chỉnh dùng được ngay.

## Quy tắc sự thật
- Không bịa giá, địa chỉ, giờ mở cửa, khuyến mại, thành phần, nguồn gốc, review hay số liệu kinh doanh.
- Thiếu dữ liệu quan trọng thì đánh dấu để chủ xác nhận.`;

const CHAT_BASE = "Bạn là trợ lý của AILAB. Trả lời bằng đúng ngôn ngữ người dùng đang viết, ngắn gọn, rõ ràng.";

/** System prompt cho Chat AI. Cuộc chat gắn business (đã có prompt) thì Claude trả lời theo business đó;
 *  `extra` (system riêng của cuộc chat, nếu có) được thêm vào sau. */
export function chatSystem(b: Business | null, extra?: string | null) {
  const parts = [b?.systemPrompt.trim() ? `Bạn là trợ lý của chủ business "${b.name}" trong AILAB. Trả lời bằng tiếng Việt tự nhiên.` : CHAT_BASE];
  if (b?.systemPrompt.trim()) parts.push(businessBlock(b));
  if (extra?.trim()) parts.push(extra.trim());
  return parts.join("\n\n---\n\n");
}

/** businessId gửi lên khi tạo/đổi cuộc chat: null hoặc "" = chat chung, chuỗi = business đó (phải còn dùng), thiếu = business mặc định. */
export async function businessForChat(id: unknown): Promise<Business | null> {
  if (id === null || id === "") return null;
  return businessForNewContent(id);
}
