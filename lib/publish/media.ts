import "server-only";
import { createHmac } from "node:crypto";
import { appUrl } from "../http";
import { safeEqual } from "../crypto";

/**
 * Link tải file tạm thời có chữ ký, để Facebook/TikTok tự kéo ảnh/video từ Drive
 * (Drive của bạn vẫn riêng tư). Hết hạn sau ttl giây.
 */
const key = () => createHmac("sha256", "ailab-media").update(process.env.ENCRYPTION_KEY || "").digest();
const sig = (s: string) => createHmac("sha256", key()).update(s).digest("base64url");

export function signMedia(assetId: string, ttlSec = 3600) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const payload = `${assetId}.${exp}`;
  return `${appUrl()}/api/publish/media/${payload}.${sig(payload)}`;
}

export function verifyMedia(token: string): string | null {
  const m = token.match(/^([0-9a-f-]{36})\.(\d{10})\.([A-Za-z0-9_-]{43})$/);
  if (!m) return null;
  if (Number(m[2]) < Date.now() / 1000) return null;
  return safeEqual(sig(`${m[1]}.${m[2]}`), m[3]) ? m[1] : null;
}
