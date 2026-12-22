import { NextRequest, NextResponse } from "next/server";

// Lớp chặn nhanh ở edge: chưa có cookie phiên thì về /login.
// Việc kiểm tra phiên thật (DB, 2FA, quyền) nằm ở server (lib/auth/session.ts).
const PUBLIC = ["/login", "/setup", "/invite"];
const COOKIE = process.env.NODE_ENV === "production" ? "__Host-ailab_s" : "ailab_s";

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/") || PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return NextResponse.next();
  }
  if (!req.cookies.get(COOKIE)) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
