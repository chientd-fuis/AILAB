import "server-only";
import { appUrl, HttpError } from "../http";
import * as M from "./mock";

/**
 * TikTok: gửi video vào hộp thư TikTok của bạn dưới dạng bản nháp (Content Posting API, "upload to inbox").
 * Bạn mở app TikTok, viết caption (AILAB gửi kèm qua Telegram để copy) rồi bấm đăng.
 * Đăng thẳng công khai (Direct Post) cần TikTok duyệt app, nên AILAB chưa dùng.
 */

const API = "https://open.tiktokapis.com/v2";
export const TT_SCOPES = ["user.info.basic", "video.upload"];
/** Gửi qua máy chủ Vercel nên giới hạn kích thước để kịp trong thời gian chạy tối đa. */
export const TT_MAX_BYTES = 250 * 1024 * 1024;

export const ttConfigured = () => M.publishMock() || (!!process.env.TIKTOK_CLIENT_KEY && !!process.env.TIKTOK_CLIENT_SECRET);
export const ttRedirectUri = () => `${appUrl()}/api/platforms/tiktok/callback`;

export class TtError extends HttpError {
  constructor(msg: string, public tokenInvalid = false) {
    super(502, msg, tokenInvalid ? "tt_token" : "tt_error");
  }
}

export function ttAuthUrl(state: string) {
  if (M.publishMock()) return `${appUrl()}/api/platforms/tiktok/callback?code=mock&state=${encodeURIComponent(state)}`;
  const u = new URL("https://www.tiktok.com/v2/auth/authorize/");
  u.searchParams.set("client_key", process.env.TIKTOK_CLIENT_KEY!);
  u.searchParams.set("scope", TT_SCOPES.join(","));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("redirect_uri", ttRedirectUri());
  u.searchParams.set("state", state);
  return u.toString();
}

export type TtTokens = { accessToken: string; refreshToken: string; expiresAt: Date; refreshExpiresAt: Date; openId: string };

async function tokenCall(params: Record<string, string>): Promise<TtTokens> {
  const res = await fetch(`${API}/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_key: process.env.TIKTOK_CLIENT_KEY!, client_secret: process.env.TIKTOK_CLIENT_SECRET!, ...params }),
    cache: "no-store",
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.error) throw new TtError(`TikTok từ chối đăng nhập: ${d.error_description ?? d.error ?? res.status}`, true);
  return {
    accessToken: d.access_token, refreshToken: d.refresh_token, openId: d.open_id,
    expiresAt: new Date(Date.now() + (d.expires_in ?? 86400) * 1000),
    refreshExpiresAt: new Date(Date.now() + (d.refresh_expires_in ?? 31536000) * 1000),
  };
}

export async function ttCompleteOAuth(code: string): Promise<TtTokens & { name: string; avatar: string | null }> {
  if (M.publishMock())
    return { accessToken: "mock-tt", refreshToken: "mock-tt-r", openId: "tt_open_1", expiresAt: new Date(Date.now() + 86400e3), refreshExpiresAt: new Date(Date.now() + 365 * 86400e3), name: "chien.ailab", avatar: null };
  const t = await tokenCall({ code, grant_type: "authorization_code", redirect_uri: ttRedirectUri() });
  const me = await call<any>(t.accessToken, "GET", "/user/info/?fields=open_id,display_name,avatar_url");
  return { ...t, name: me.user?.display_name ?? "TikTok", avatar: me.user?.avatar_url ?? null };
}

export async function ttRefresh(refreshToken: string): Promise<TtTokens> {
  if (M.publishMock()) return { accessToken: "mock-tt", refreshToken, openId: "tt_open_1", expiresAt: new Date(Date.now() + 86400e3), refreshExpiresAt: new Date(Date.now() + 365 * 86400e3) };
  return tokenCall({ grant_type: "refresh_token", refresh_token: refreshToken });
}

async function call<T>(token: string, method: "GET" | "POST", path: string, json?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(json ? { "Content-Type": "application/json; charset=UTF-8" } : {}) },
    body: json ? JSON.stringify(json) : undefined,
    cache: "no-store",
  });
  const d = await res.json().catch(() => ({}));
  const code = d.error?.code;
  if (!res.ok || (code && code !== "ok")) {
    const invalid = code === "access_token_invalid" || res.status === 401;
    const msg = invalid
      ? "Token TikTok hết hiệu lực. Vào Cài đặt → Kết nối để kết nối lại."
      : code === "scope_not_authorized"
        ? "App TikTok chưa được cấp quyền video.upload. Kiểm tra Content Posting API trong TikTok for Developers."
        : code === "spam_risk_too_many_pending_share"
          ? "Hộp thư TikTok đang có quá nhiều bản nháp chờ đăng. Mở app TikTok đăng hoặc xoá bớt rồi thử lại."
          : `TikTok lỗi: ${d.error?.message || code || res.status}`;
    throw new TtError(msg, invalid);
  }
  return d.data as T;
}

/**
 * Gửi video vào hộp thư TikTok. Đọc file theo từng khúc từ Drive (readChunk) rồi đẩy lên TikTok.
 * Quy tắc khúc của TikTok: 5–64 MB mỗi khúc, khúc cuối gộp phần dư; video < 5 MB gửi 1 khúc.
 */
export async function ttUploadToInbox(token: string, size: number, mimeType: string, readChunk: (start: number, end: number) => Promise<Buffer>): Promise<string> {
  // Thông báo cố định (TT_MAX_BYTES = 250 MB) để lưu vào lỗi lần đăng và dịch được khi hiển thị
  if (size > TT_MAX_BYTES) throw new HttpError(413, "Video lớn hơn 250 MB, hãy chọn nhắc đăng tay cho bài này.");
  if (M.publishMock()) {
    const s = M.load();
    const publishId = M.mockId("v_inbox");
    s.tt.push({ publishId, openId: "tt_open_1", size, status: "SEND_TO_USER_INBOX", createdAt: Date.now() });
    M.save(s);
    return publishId;
  }
  const MB = 1024 * 1024;
  const chunk = size < 5 * MB ? size : 10 * MB;
  const count = size < 5 * MB ? 1 : Math.floor(size / chunk);
  const init = await call<{ publish_id: string; upload_url: string }>(token, "POST", "/post/publish/inbox/video/init/", {
    source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: chunk, total_chunk_count: count },
  });
  for (let i = 0; i < count; i++) {
    const start = i * chunk;
    const end = i === count - 1 ? size - 1 : start + chunk - 1;
    const buf = await readChunk(start, end);
    const res = await fetch(init.upload_url, {
      method: "PUT",
      headers: { "Content-Type": mimeType, "Content-Length": String(buf.length), "Content-Range": `bytes ${start}-${end}/${size}` },
      body: new Uint8Array(buf),
    });
    if (!res.ok && res.status !== 206 && res.status !== 201) throw new TtError(`Tải video lên TikTok lỗi ở khúc ${i + 1}/${count} (HTTP ${res.status})`);
  }
  return init.publish_id;
}

/** Trạng thái bản gửi: PROCESSING_UPLOAD | SEND_TO_USER_INBOX | PUBLISH_COMPLETE | FAILED */
export async function ttStatus(token: string, publishId: string): Promise<{ status: string; reason: string | null }> {
  if (M.publishMock()) {
    const u = M.load().tt.find((x) => x.publishId === publishId);
    return { status: u?.status ?? "FAILED", reason: u ? null : "not found" };
  }
  const d = await call<any>(token, "POST", "/post/publish/status/fetch/", { publish_id: publishId });
  return { status: d.status, reason: d.fail_reason ?? null };
}
