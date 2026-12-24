import "server-only";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { langFromCookieHeader, translate, type Vars } from "@/lib/i18n";

/** Lỗi trả về cho người dùng. `message` là chữ tiếng Việt (khoá từ điển), có thể chứa {biến} lấy từ `vars`;
 *  route() dịch sang ngôn ngữ của người dùng trước khi trả về. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string, public vars?: Vars) {
    super(message);
  }
}

/** Địa chỉ gốc của app (link mời, chuyển hướng). Thiếu APP_URL thì trên Vercel lấy tên miền production. */
export const appUrl = () =>
  (process.env.APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
    "http://localhost:3000"
  ).replace(/\/$/, "");

const hostOf = (u: string) => {
  try { return new URL(u).host; } catch { return ""; }
};

export async function clientInfo() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
  return { ip, userAgent: h.get("user-agent") || "" };
}

/** Chặn CSRF: mọi request ghi phải đến từ chính app. Chấp nhận origin của APP_URL, hoặc origin trùng tên miền
 *  mà request gửi tới (cùng trang: tên miền Vercel, link preview, tên miền riêng) — trang lạ không làm được việc này. */
async function checkOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (!origin) throw new HttpError(403, "Origin không hợp lệ");
  if (origin === new URL(appUrl()).origin) return;
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0].trim();
  const proto = (req.headers.get("x-forwarded-proto") || "").split(",")[0].trim();
  const o = (() => { try { return new URL(origin); } catch { return null; } })();
  const sameHost = !!o && !!host && o.host === host && (!proto || o.protocol === `${proto}:`);
  if (!sameHost) {
    console.warn(`Chặn origin ${origin} (host ${host}, APP_URL ${hostOf(appUrl())})`);
    throw new HttpError(403, "Origin không hợp lệ");
  }
}

/** Bọc route handler: kiểm tra origin, đổi lỗi thành JSON. */
export function route<C = unknown>(fn: (req: Request, ctx: C) => Promise<Response | unknown>) {
  return async (req: Request, ctx: C) => {
    try {
      await checkOrigin(req);
      const out = await fn(req, ctx);
      return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
    } catch (e) {
      const lang = langFromCookieHeader(req.headers.get("cookie"));
      if (e instanceof HttpError) {
        return NextResponse.json({ error: translate(lang, e.message, e.vars), code: e.code }, { status: e.status });
      }
      console.error(e);
      return NextResponse.json({ error: translate(lang, "Lỗi máy chủ") }, { status: 500 });
    }
  };
}

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "Body không phải JSON");
  }
}

export function str(v: unknown, name: string, max = 500): string {
  if (typeof v !== "string" || !v.trim()) throw new HttpError(400, "Thiếu {name}", undefined, { name });
  if (v.length > max) throw new HttpError(400, "{name} quá dài", undefined, { name });
  return v.trim();
}

/** Như str() nhưng giữ nguyên khoảng trắng (dùng cho nội dung code). */
export function rawStr(v: unknown, name: string, max: number): string {
  if (typeof v !== "string" || !v.trim()) throw new HttpError(400, "Thiếu {name}", undefined, { name });
  if (v.length > max) throw new HttpError(400, "{name} quá dài", undefined, { name });
  return v;
}
