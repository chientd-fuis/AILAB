import { requireAuth } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/ratelimit";
import { aiEditSnippet } from "@/lib/code/ai";
import { DEFAULT_MODEL, isModel } from "@/lib/defaults";
import { body, rawStr, route, str } from "@/lib/http";

export const maxDuration = 300;

/** Chế độ dán code: Claude sửa đoạn code, trả về để xem diff và copy. Không lưu, không commit. */
export const POST = route(async (req) => {
  const { user } = await requireAuth({ owner: true });
  await rateLimit(`code-edit:${user.id}`, 40, 3600);
  const b = await body(req);
  const r = await aiEditSnippet({
    userId: user.id,
    code: rawStr(b.code, "code", 200_000),
    language: typeof b.language === "string" ? b.language.slice(0, 40) : "",
    instruction: str(b.instruction, "yêu cầu sửa", 4000),
    model: isModel(b.model) ? b.model : DEFAULT_MODEL,
  });
  return r;
});
