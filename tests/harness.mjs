// Dùng chung cho các bộ kiểm thử: client có cookie, hàm check.
import { Secret, TOTP } from "otpauth";

export const BASE = process.env.BASE || "http://localhost:3000";
export const PASSWORD = process.env.OWNER_PASSWORD;
export const MEMBER_PASSWORD = "mat-khau-thanh-vien-1";

export class Client {
  constructor(name) { this.name = name; this.cookies = {}; }
  async req(method, path, json, { origin = BASE } = {}) {
    const headers = { Origin: origin, Cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join("; ") };
    if (json !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(BASE + path, { method, headers, body: json !== undefined ? JSON.stringify(json) : undefined, redirect: "manual" });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const [kv] = sc.split(";"); const i = kv.indexOf("=");
      const k = kv.slice(0, i), v = kv.slice(i + 1);
      if (v === "" || /max-age=0|expires=Thu, 01 Jan 1970/i.test(sc)) delete this.cookies[k]; else this.cookies[k] = v;
    }
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  }
  /** Gửi dữ liệu nhị phân tới một URL đầy đủ (dùng cho upload). */
  async raw(method, url, bytes, contentType, extra = {}) {
    const headers = { Origin: BASE, "Content-Type": contentType, Cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join("; "), ...extra };
    const res = await fetch(url, { method, headers, body: bytes });
    const buf = Buffer.from(await res.arrayBuffer());
    let data; try { data = JSON.parse(buf.toString()); } catch { data = buf; }
    return { status: res.status, data, headers: res.headers };
  }
}

export const result = { pass: 0, fail: 0 };
export function check(name, cond, extra) {
  if (cond) { result.pass++; console.log("  ✔", name); } else { result.fail++; console.log("  ✘", name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ""); }
}
export const totpCode = (secret) => new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30 }).generate();


/** Đăng nhập tài khoản chủ (db:migrate đã tạo từ OWNER_EMAIL + OWNER_PASSWORD) và bật 2FA. */
export async function setupOwner() {
  const c = new Client("owner");
  await c.req("POST", "/api/auth/login", { email: process.env.OWNER_EMAIL, password: PASSWORD });
  const r = await c.req("POST", "/api/auth/totp/enroll", {});
  await c.req("POST", "/api/auth/totp/confirm", { code: totpCode(r.data.secret) });
  return c;
}
export async function addMember(owner, name, email) {
  let r = await owner.req("POST", "/api/invites", { note: name });
  const token = r.data.url.split("/invite/")[1];
  const c = new Client(name);
  await c.req("POST", "/api/invites/accept", { action: "join", token, name, email, password: MEMBER_PASSWORD });
  r = await owner.req("GET", "/api/members");
  return { c, id: r.data.members.find((m) => m.email === email).id };
}
