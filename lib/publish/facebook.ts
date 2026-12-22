import "server-only";
import { appUrl, HttpError } from "../http";
import * as M from "./mock";

/**
 * Facebook Graph API cho Fanpage.
 * - Đăng nhập Facebook một lần → lấy token Page dài hạn (không hết hạn nếu bạn không đổi mật khẩu / gỡ quyền).
 * - Đăng chữ, 1 ảnh, nhiều ảnh, hoặc 1 video.
 * - Hẹn giờ dùng tính năng có sẵn của Facebook (scheduled_publish_time), nên không cần máy chủ chạy đúng giờ.
 */

const V = () => process.env.FB_GRAPH_VERSION || "v23.0";
const GRAPH = () => `https://graph.facebook.com/${V()}`;
const GRAPH_VIDEO = () => `https://graph-video.facebook.com/${V()}`;
export const SCOPES = ["pages_show_list", "pages_manage_posts", "pages_read_engagement"];
/** Facebook chỉ nhận hẹn giờ từ 10 phút đến tối đa 30 ngày (để dư 1 ngày cho an toàn). */
export const FB_MIN_SCHEDULE_MS = 10 * 60 * 1000;
export const FB_MAX_SCHEDULE_MS = 29 * 24 * 3600 * 1000;

export const fbConfigured = () => M.publishMock() || (!!process.env.META_APP_ID && !!process.env.META_APP_SECRET);
export const fbRedirectUri = () => `${appUrl()}/api/platforms/facebook/callback`;

export class FbError extends HttpError {
  constructor(msg: string, public fbCode?: number, public tokenInvalid = false) {
    super(502, msg, tokenInvalid ? "fb_token" : "fb_error");
  }
}

async function graph<T = any>(url: string, params: Record<string, string | undefined>, method: "GET" | "POST" | "DELETE" = "GET"): Promise<T> {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) p.set(k, v);
  const res = await fetch(method === "GET" ? `${url}?${p}` : url, {
    method,
    headers: method === "GET" ? undefined : { "Content-Type": "application/x-www-form-urlencoded" },
    body: method === "GET" ? undefined : p,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const e = data.error ?? {};
    const invalid = e.code === 190 || e.code === 102 || e.error_subcode === 460 || e.error_subcode === 463;
    const msg = invalid
      ? "Token Facebook hết hiệu lực (đổi mật khẩu hoặc gỡ quyền). Vào Cài đặt → Kết nối để kết nối lại."
      : e.code === 200 || e.code === 10
        ? `Facebook từ chối quyền: ${e.message ?? ""}. Kiểm tra app đã có quyền pages_manage_posts.`
        : `Facebook lỗi: ${e.message ?? res.status}`;
    throw new FbError(msg, e.code, invalid);
  }
  return data as T;
}

export function fbAuthUrl(state: string) {
  if (M.publishMock()) return `${appUrl()}/api/platforms/facebook/callback?code=mock&state=${encodeURIComponent(state)}`;
  const u = new URL(`https://www.facebook.com/${V()}/dialog/oauth`);
  u.searchParams.set("client_id", process.env.META_APP_ID!);
  u.searchParams.set("redirect_uri", fbRedirectUri());
  u.searchParams.set("state", state);
  u.searchParams.set("scope", SCOPES.join(","));
  u.searchParams.set("response_type", "code");
  return u.toString();
}

export type FbPage = { id: string; name: string; picture: string | null; token: string };

/** Đổi code → token người dùng dài hạn → token của từng Fanpage. */
export async function fbCompleteOAuth(code: string): Promise<FbPage[]> {
  if (M.publishMock()) return M.MOCK_PAGES.map((p) => ({ ...p, token: `mock-page-token-${p.id}` }));
  const id = process.env.META_APP_ID!, secret = process.env.META_APP_SECRET!;
  const short = await graph<{ access_token: string }>(`${GRAPH()}/oauth/access_token`, { client_id: id, client_secret: secret, redirect_uri: fbRedirectUri(), code });
  const long = await graph<{ access_token: string }>(`${GRAPH()}/oauth/access_token`, {
    grant_type: "fb_exchange_token", client_id: id, client_secret: secret, fb_exchange_token: short.access_token,
  });
  const pages: FbPage[] = [];
  let next: string | undefined = `${GRAPH()}/me/accounts`;
  let params: Record<string, string> = { access_token: long.access_token, fields: "id,name,access_token,picture{url},tasks", limit: "100" };
  while (next && pages.length < 200) {
    const r: any = await graph(next, params);
    for (const p of r.data ?? []) {
      // Cần quyền tạo nội dung trên Page
      if (Array.isArray(p.tasks) && !p.tasks.includes("CREATE_CONTENT") && !p.tasks.includes("MANAGE")) continue;
      pages.push({ id: p.id, name: p.name, picture: p.picture?.data?.url ?? null, token: p.access_token });
    }
    next = r.paging?.next;
    params = {};
  }
  return pages;
}

export type FbMedia = { url: string; mimeType: string };
export type FbResult = { externalId: string; permalink: string | null; native: boolean };

/**
 * Đăng lên Page. scheduledAt != null → hẹn giờ trên Facebook (phải cách hiện tại 10 phút – 29 ngày).
 * Có video → chỉ đăng video đầu tiên. Không có video → 0, 1 hoặc nhiều ảnh.
 */
export async function fbPublish(pageId: string, token: string, o: { caption: string; media: FbMedia[]; scheduledAt: Date | null }): Promise<FbResult> {
  const sched = o.scheduledAt
    ? { published: "false", scheduled_publish_time: String(Math.floor(o.scheduledAt.getTime() / 1000)) }
    : {};
  const video = o.media.find((m) => m.mimeType.startsWith("video/"));
  const images = o.media.filter((m) => m.mimeType.startsWith("image/")).slice(0, 10);

  if (M.publishMock()) {
    const s = M.load();
    const kind = video ? "video" : images.length === 1 ? "photo" : "feed";
    const post: M.FbPost = { id: `${pageId}_${M.mockId("p").slice(2)}`, pageId, kind, message: o.caption, media: (video ? [video] : images).map((m) => m.url), scheduledAt: o.scheduledAt?.getTime() ?? null, createdAt: Date.now(), deleted: false };
    if (/\[fb-fail\]/.test(o.caption)) throw new FbError("Facebook lỗi: (giả lập) bài bị từ chối");
    s.fb.push(post);
    M.save(s);
    return { externalId: post.id, permalink: o.scheduledAt ? null : `https://www.facebook.com/${post.id}`, native: !!o.scheduledAt };
  }

  if (video) {
    const r = await graph<{ id: string }>(`${GRAPH_VIDEO()}/${pageId}/videos`, { access_token: token, file_url: video.url, description: o.caption, ...sched }, "POST");
    return { externalId: r.id, permalink: o.scheduledAt ? null : `https://www.facebook.com/${pageId}/videos/${r.id}`, native: !!o.scheduledAt };
  }
  if (images.length === 1) {
    const r = await graph<{ id: string; post_id?: string }>(`${GRAPH()}/${pageId}/photos`, { access_token: token, url: images[0].url, caption: o.caption, ...sched }, "POST");
    const id = r.post_id ?? r.id;
    return { externalId: id, permalink: o.scheduledAt ? null : `https://www.facebook.com/${id}`, native: !!o.scheduledAt };
  }
  const attached: Record<string, string> = {};
  for (let i = 0; i < images.length; i++) {
    // Ảnh chưa đăng, chỉ để gắn vào bài; temporary=true khi bài được hẹn giờ.
    const ph = await graph<{ id: string }>(`${GRAPH()}/${pageId}/photos`, { access_token: token, url: images[i].url, published: "false", ...(o.scheduledAt ? { temporary: "true" } : {}) }, "POST");
    attached[`attached_media[${i}]`] = JSON.stringify({ media_fbid: ph.id });
  }
  const r = await graph<{ id: string }>(`${GRAPH()}/${pageId}/feed`, { access_token: token, message: o.caption, ...attached, ...sched }, "POST");
  return { externalId: r.id, permalink: o.scheduledAt ? null : `https://www.facebook.com/${r.id}`, native: !!o.scheduledAt };
}

/** Kiểm tra bài hẹn giờ đã lên chưa. */
export async function fbCheck(token: string, externalId: string, now = Date.now()): Promise<{ published: boolean; permalink: string | null; gone: boolean }> {
  if (M.publishMock()) {
    const p = M.load().fb.find((x) => x.id === externalId);
    if (!p || p.deleted) return { published: false, permalink: null, gone: true };
    const published = !p.scheduledAt || p.scheduledAt <= now;
    return { published, permalink: published ? `https://www.facebook.com/${p.id}` : null, gone: false };
  }
  try {
    const r = await graph<any>(`${GRAPH()}/${externalId}`, { access_token: token, fields: externalId.includes("_") ? "is_published,permalink_url" : "published,permalink_url" });
    const published = r.is_published ?? r.published ?? false;
    const link = r.permalink_url ? (r.permalink_url.startsWith("http") ? r.permalink_url : `https://www.facebook.com${r.permalink_url}`) : null;
    return { published: !!published, permalink: link, gone: false };
  } catch (e) {
    if (e instanceof FbError && (e.fbCode === 100 || e.fbCode === 803)) return { published: false, permalink: null, gone: true };
    throw e;
  }
}

/** Xoá bài (dùng khi huỷ bài đang hẹn giờ). */
export async function fbDelete(token: string, externalId: string) {
  if (M.publishMock()) {
    const s = M.load();
    const p = s.fb.find((x) => x.id === externalId);
    if (p) p.deleted = true;
    M.save(s);
    return;
  }
  await graph(`${GRAPH()}/${externalId}`, { access_token: token }, "DELETE");
}
