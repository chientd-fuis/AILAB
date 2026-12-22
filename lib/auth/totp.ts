import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { Secret, TOTP } from "otpauth";
import QRCode from "qrcode";
import { db, schema } from "../db";
import type { User } from "../db/schema";
import { decrypt, encrypt, randomToken, sha256 } from "../crypto";

const make = (secret: Secret, label: string) =>
  new TOTP({ issuer: "AILAB", label, algorithm: "SHA1", digits: 6, period: 30, secret });

/** Tạo secret mới (chưa bật), trả về mã QR để quét. */
export async function startTotpEnroll(user: User) {
  const secret = new Secret({ size: 20 });
  await db.update(schema.users).set({ totpPendingEnc: encrypt(secret.base32) }).where(eq(schema.users.id, user.id));
  const uri = make(secret, user.email).toString();
  return { qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }), secret: secret.base32 };
}

function check(secretB32: string, label: string, code: string) {
  const clean = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  return make(Secret.fromBase32(secretB32), label).validate({ token: clean, window: 1 }) !== null;
}

/** Xác nhận mã lần đầu → bật 2FA, sinh 10 mã khôi phục (chỉ trả về một lần). */
export async function confirmTotpEnroll(user: User, code: string): Promise<string[] | null> {
  if (!user.totpPendingEnc) return null;
  const secret = decrypt(user.totpPendingEnc);
  if (!check(secret, user.email, code)) return null;
  await db
    .update(schema.users)
    .set({ totpSecretEnc: encrypt(secret), totpPendingEnc: null, totpEnabled: true })
    .where(eq(schema.users.id, user.id));
  return regenerateRecoveryCodes(user.id);
}

export function verifyTotp(user: User, code: string) {
  if (!user.totpEnabled || !user.totpSecretEnc) return false;
  return check(decrypt(user.totpSecretEnc), user.email, code);
}

export async function regenerateRecoveryCodes(userId: string) {
  const codes = Array.from({ length: 10 }, () => {
    const t = randomToken(8).replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 10);
    return `${t.slice(0, 5)}-${t.slice(5, 10)}`;
  });
  await db.delete(schema.recoveryCodes).where(eq(schema.recoveryCodes.userId, userId));
  await db.insert(schema.recoveryCodes).values(codes.map((c) => ({ userId, codeHash: sha256(c) })));
  return codes;
}

/** Dùng một mã khôi phục (mỗi mã dùng được một lần). */
export async function useRecoveryCode(userId: string, code: string) {
  const norm = code.trim().toUpperCase();
  const [row] = await db
    .update(schema.recoveryCodes)
    .set({ usedAt: new Date() })
    .where(
      and(eq(schema.recoveryCodes.userId, userId), eq(schema.recoveryCodes.codeHash, sha256(norm)), isNull(schema.recoveryCodes.usedAt))
    )
    .returning();
  return !!row;
}
