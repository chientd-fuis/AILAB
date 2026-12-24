import "server-only";
import type { TemplateField } from "../db/schema";
import { isModel } from "../defaults";
import { HttpError } from "../http";

const KEY = /^[a-z][a-z0-9_]{0,30}$/;
const TYPES = ["text", "textarea", "select", "number"] as const;

export function cleanFields(raw: unknown): TemplateField[] {
  if (!Array.isArray(raw)) throw new HttpError(400, "fields phải là danh sách");
  if (raw.length > 15) throw new HttpError(400, "Tối đa 15 ô nhập");
  const seen = new Set<string>();
  return raw.map((f: any, i) => {
    const key = String(f?.key ?? "").trim();
    if (!KEY.test(key)) throw new HttpError(400, "Ô {n}: mã phải viết thường, không dấu, ví dụ \"topic\"", undefined, { n: i + 1 });
    if (key === "platform") throw new HttpError(400, "\"platform\" là mã dành riêng");
    if (seen.has(key)) throw new HttpError(400, "Mã ô \"{key}\" bị trùng", undefined, { key });
    seen.add(key);
    const type = TYPES.includes(f?.type) ? f.type : "text";
    const options = type === "select" ? (Array.isArray(f.options) ? f.options : String(f.options ?? "").split(",")).map((o: unknown) => String(o).trim()).filter(Boolean).slice(0, 20) : undefined;
    if (type === "select" && !options?.length) throw new HttpError(400, "Ô \"{key}\" cần ít nhất một lựa chọn", undefined, { key });
    return {
      key,
      label: String(f?.label ?? key).trim().slice(0, 60) || key,
      type,
      ...(options ? { options } : {}),
      required: f?.required === true,
      placeholder: typeof f?.placeholder === "string" ? f.placeholder.slice(0, 120) : undefined,
    };
  });
}

export function cleanTemplate(b: any) {
  const name = String(b?.name ?? "").trim();
  if (!name) throw new HttpError(400, "Thiếu tên mẫu");
  const kind: "social_post" | "video_script" | null = b?.kind === "social_post" ? "social_post" : b?.kind === "video_script" ? "video_script" : null;
  if (!kind) throw new HttpError(400, "Loại nội dung không hợp lệ");
  const prompt = String(b?.prompt ?? "").trim();
  if (!prompt) throw new HttpError(400, "Thiếu prompt");
  return {
    name: name.slice(0, 80),
    kind: kind as "social_post" | "video_script",
    platform: String(b?.platform ?? "").trim().slice(0, 40) || "Khác",
    description: String(b?.description ?? "").slice(0, 300),
    fields: cleanFields(b?.fields ?? []),
    prompt: prompt.slice(0, 6000),
    model: isModel(b?.model) ? b.model : "claude-sonnet-5-5",
    skillId: typeof b?.skillId === "string" && b.skillId ? b.skillId : null,
    skillVersion: b?.skillVersion ? Math.max(1, Math.round(Number(b.skillVersion))) : null,
    businessId: typeof b?.businessId === "string" && b.businessId ? b.businessId : null,
    active: b?.active !== false,
  };
}
