import "server-only";
import { createHash, createHmac } from "node:crypto";
import { appUrl } from "../http";
import { safeEqual } from "../crypto";

/**
 * Upstash QStash: hẹn một lần gọi /api/publish/tick đúng giờ.
 * Không có QStash vẫn chạy được: tick còn được gọi bởi cron hằng ngày và mỗi khi có người mở lịch / bài viết.
 */
export const qstashConfigured = () => !!process.env.QSTASH_TOKEN;
const BASE = () => (process.env.QSTASH_URL || "https://qstash.upstash.io").replace(/\/$/, "");
export const tickUrl = () => `${appUrl()}/api/publish/tick`;

/** Hẹn gọi tick lúc `at`. Trả messageId, hoặc null nếu chưa cấu hình / lỗi (không làm hỏng việc lên lịch). */
export async function enqueueTick(at: Date): Promise<string | null> {
  if (!qstashConfigured()) return null;
  try {
    const res = await fetch(`${BASE()}/v2/publish/${tickUrl()}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.QSTASH_TOKEN}`,
        "Content-Type": "application/json",
        "Upstash-Not-Before": String(Math.max(Math.floor(at.getTime() / 1000), Math.floor(Date.now() / 1000))),
        "Upstash-Retries": "3",
      },
      body: JSON.stringify({ at: at.toISOString() }),
    });
    if (!res.ok) {
      console.error("qstash enqueue", res.status, await res.text().catch(() => ""));
      return null;
    }
    const d = await res.json();
    return d.messageId ?? null;
  } catch (e) {
    console.error("qstash enqueue", e);
    return null;
  }
}

export async function cancelTick(messageId: string | null) {
  if (!messageId || !qstashConfigured()) return;
  await fetch(`${BASE()}/v2/messages/${messageId}`, { method: "DELETE", headers: { Authorization: `Bearer ${process.env.QSTASH_TOKEN}` } }).catch(() => {});
}

const b64url = (b: Buffer) => b.toString("base64url");

/** Kiểm tra header Upstash-Signature (JWT HS256) bằng khoá hiện tại hoặc khoá kế tiếp. */
export function verifyQstash(signature: string | null, rawBody: string, url = tickUrl()): boolean {
  if (!signature) return false;
  const keys = [process.env.QSTASH_CURRENT_SIGNING_KEY, process.env.QSTASH_NEXT_SIGNING_KEY].filter(Boolean) as string[];
  const parts = signature.split(".");
  if (parts.length !== 3 || !keys.length) return false;
  const [h, p, s] = parts;
  const ok = keys.some((k) => safeEqual(b64url(createHmac("sha256", k).update(`${h}.${p}`).digest()), s));
  if (!ok) return false;
  try {
    const claims = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== "Upstash") return false;
    if (claims.exp && now > claims.exp + 60) return false;
    if (claims.nbf && now < claims.nbf - 60) return false;
    if (claims.sub && claims.sub !== url) return false;
    const bodyHash = b64url(createHash("sha256").update(rawBody).digest()).replace(/=+$/, "");
    if (claims.body && claims.body.replace(/=+$/, "") !== bodyHash) return false;
    return true;
  } catch {
    return false;
  }
}
