import "server-only";
import { headers } from "next/headers";
import { NextResponse } from "next/server";

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

export async function clientInfo() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
  return { ip, userAgent: h.get("user-agent") || "" };
}

/** Chặn CSRF: mọi request ghi phải đến từ chính origin của app. */
async function checkOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  const allowed = new URL(appUrl()).origin;
  if (!origin || origin !== allowed) throw new HttpError(403, "Origin không hợp lệ");
}

/** Bọc route handler: kiểm tra origin, đổi lỗi thành JSON. */
export function route<C = unknown>(fn: (req: Request, ctx: C) => Promise<Response | unknown>) {
  return async (req: Request, ctx: C) => {
    try {
      await checkOrigin(req);
      const out = await fn(req, ctx);
      return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) {
        return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
      }
      console.error(e);
      return NextResponse.json({ error: "Lỗi máy chủ" }, { status: 500 });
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
  if (typeof v !== "string" || !v.trim()) throw new HttpError(400, `Thiếu ${name}`);
  if (v.length > max) throw new HttpError(400, `${name} quá dài`);
  return v.trim();
}

/** Như str() nhưng giữ nguyên khoảng trắng (dùng cho nội dung code). */
export function rawStr(v: unknown, name: string, max: number): string {
  if (typeof v !== "string" || !v.trim()) throw new HttpError(400, `Thiếu ${name}`);
  if (v.length > max) throw new HttpError(400, `${name} quá dài`);
  return v;
}
