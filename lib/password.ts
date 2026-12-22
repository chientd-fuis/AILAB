// Dùng chung cho app và scripts/migrate.ts (nên không import "server-only").
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const N = 32768, R = 8, P = 1, LEN = 32;
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 200;

const derive = (pw: string, salt: Buffer, n: number, r: number, p: number, len: number) =>
  new Promise<Buffer>((ok, bad) =>
    scrypt(pw.normalize("NFKC"), salt, len, { N: n, r, p, maxmem: 256 * n * r }, (e, k) => (e ? bad(e) : ok(k)))
  );

/** Trả về lỗi để hiện cho người dùng, hoặc null nếu mật khẩu dùng được. */
export function passwordProblem(pw: unknown): string | null {
  if (typeof pw !== "string" || pw.length < PASSWORD_MIN) return `Mật khẩu phải có ít nhất ${PASSWORD_MIN} ký tự`;
  if (pw.length > PASSWORD_MAX) return "Mật khẩu quá dài";
  if (new Set(pw).size < 5) return "Mật khẩu quá dễ đoán";
  return null;
}

/** scrypt$N$r$p$<salt>$<hash> (base64url). */
export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const k = await derive(pw, salt, N, R, P, LEN);
  return ["scrypt", N, R, P, salt.toString("base64url"), k.toString("base64url")].join("$");
}

let dummy: Promise<string> | undefined;

/** Không có tài khoản/mật khẩu vẫn tính băm, để thời gian trả lời không lộ email nào tồn tại. */
export async function verifyPassword(pw: unknown, stored: string | null | undefined) {
  const input = typeof pw === "string" && pw.length <= PASSWORD_MAX ? pw : "";
  const target = stored ?? (await (dummy ??= hashPassword(randomBytes(16).toString("hex"))));
  const [alg, n, r, p, salt, hash] = target.split("$");
  if (alg !== "scrypt") return false;
  const want = Buffer.from(hash, "base64url");
  const got = await derive(input, Buffer.from(salt, "base64url"), Number(n), Number(r), Number(p), want.length);
  return timingSafeEqual(got, want) && !!stored && input !== "";
}
