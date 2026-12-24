import "server-only";
import { eq } from "drizzle-orm";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { db, schema } from "./db";
import { decrypt, encrypt, randomToken } from "./crypto";
import { appUrl, HttpError } from "./http";

/**
 * Lưu ảnh/video vào Google Drive của chủ workspace (scope drive.file).
 * DRIVE_MOCK=1 → lưu file trên đĩa (.data/drive-mock), chỉ để chạy thử và kiểm thử.
 */

export type DriveFile = { id: string; name: string; mimeType: string; size: number };
type Conn = { refreshTokenEnc: string; email: string | null; folderId: string; connectedAt: string };

const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const DRIVE = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const SCOPES = "openid email https://www.googleapis.com/auth/drive.file";

// Không bao giờ bật giả lập trên Vercel, kể cả khi lỡ đặt biến.
export const isMock = () => process.env.DRIVE_MOCK === "1" && !process.env.VERCEL;
const MOCK_DIR = () => path.resolve(process.env.DRIVE_MOCK_DIR || ".data/drive-mock");
export const redirectUri = () => `${appUrl()}/api/settings/drive/callback`;

export const ALLOWED_TYPES: Record<string, number> = {
  "image/jpeg": 25 * 1024 * 1024,
  "image/png": 25 * 1024 * 1024,
  "image/webp": 25 * 1024 * 1024,
  "video/mp4": 1024 * 1024 * 1024,
  "video/quicktime": 1024 * 1024 * 1024,
  "video/webm": 1024 * 1024 * 1024,
};

// ---------- Kết nối ----------
async function getConn(): Promise<Conn | null> {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, "drive"));
  return (row?.value as Conn) ?? null;
}

async function saveConn(c: Conn | null) {
  if (!c) {
    await db.delete(schema.settings).where(eq(schema.settings.key, "drive"));
    return;
  }
  await db
    .insert(schema.settings)
    .values({ key: "drive", value: c })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: c, updatedAt: new Date() } });
}

export async function driveStatus() {
  if (isMock()) return { mode: "mock" as const, connected: true, email: "giả lập", configured: true };
  const c = await getConn();
  return { mode: "google" as const, connected: !!c, email: c?.email ?? null, configured: !!process.env.GOOGLE_CLIENT_ID };
}

export function authUrl(state: string) {
  const id = process.env.GOOGLE_CLIENT_ID;
  if (!id) throw new HttpError(500, "Thiếu GOOGLE_CLIENT_ID");
  const q = new URLSearchParams({
    client_id: id,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${GOOGLE_AUTH}?${q}`;
}

/** Đổi code lấy refresh token, tạo thư mục AILAB, lưu kết nối (refresh token được mã hoá). */
export async function completeOAuth(code: string) {
  const res = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }),
  });
  const tok = await res.json();
  if (!res.ok || !tok.refresh_token) throw new HttpError(400, "Google từ chối kết nối: {reason}", undefined, { reason: tok.error_description || tok.error || "không có refresh token" });
  let email: string | null = null;
  try {
    email = JSON.parse(Buffer.from(String(tok.id_token).split(".")[1], "base64url").toString()).email ?? null;
  } catch {}
  cachedToken = { token: tok.access_token, exp: Date.now() + (tok.expires_in - 60) * 1000 };
  const folderId = await ensureFolder(tok.access_token);
  await saveConn({ refreshTokenEnc: encrypt(tok.refresh_token), email, folderId, connectedAt: new Date().toISOString() });
  return { email };
}

async function ensureFolder(token: string) {
  const name = process.env.GOOGLE_DRIVE_FOLDER_NAME || "AILAB";
  const res = await fetch(`${DRIVE}/files?fields=id`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder" }),
  });
  const j = await res.json();
  if (!res.ok) throw new HttpError(502, "Không tạo được thư mục trên Drive: {msg}", undefined, { msg: String(j.error?.message) });
  return j.id as string;
}

export async function disconnect() {
  const c = await getConn();
  if (c) {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decrypt(c.refreshTokenEnc))}`, { method: "POST" }).catch(() => {});
  }
  cachedToken = null;
  await saveConn(null);
}

let cachedToken: { token: string; exp: number } | null = null;
async function accessToken(): Promise<{ token: string; folderId: string }> {
  const c = await getConn();
  if (!c) throw new HttpError(409, "Chưa kết nối Google Drive. Chủ workspace vào Cài đặt chung → Kết nối.", "drive_not_connected");
  if (cachedToken && cachedToken.exp > Date.now()) return { token: cachedToken.token, folderId: c.folderId };
  const res = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      refresh_token: decrypt(c.refreshTokenEnc),
      grant_type: "refresh_token",
    }),
  });
  const j = await res.json();
  if (!res.ok) throw new HttpError(502, "Mất kết nối Google Drive, cần kết nối lại", "drive_reauth");
  cachedToken = { token: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
  return { token: j.access_token, folderId: c.folderId };
}

// ---------- Upload ----------
export function checkUpload(mimeType: string, size: number) {
  const max = ALLOWED_TYPES[mimeType];
  if (!max) throw new HttpError(400, "Chỉ nhận ảnh JPG/PNG/WebP hoặc video MP4/MOV/WebM");
  if (!(size > 0) || size > max) throw new HttpError(400, "File quá lớn (tối đa {mb} MB)", undefined, { mb: Math.round(max / 1024 / 1024) });
}

/** Tạo phiên upload; trình duyệt PUT file thẳng lên uploadUrl (không đi qua Vercel). */
export async function createUploadSession(name: string, mimeType: string, size: number): Promise<{ uploadUrl: string }> {
  checkUpload(mimeType, size);
  const safeName = name.replace(/[\\/]/g, "_").slice(0, 180);
  if (isMock()) {
    const id = randomToken(12);
    await mkdir(MOCK_DIR(), { recursive: true });
    await writeFile(path.join(MOCK_DIR(), `${id}.json`), JSON.stringify({ id, name: safeName, mimeType, size, uploaded: false }));
    return { uploadUrl: `${appUrl()}/api/creator/uploads/mock/${id}` };
  }
  const { token, folderId } = await accessToken();
  const res = await fetch(`${UPLOAD}/files?uploadType=resumable&fields=id,name,mimeType,size`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": mimeType,
      "X-Upload-Content-Length": String(size),
      Origin: appUrl(), // cho phép trình duyệt PUT trực tiếp (CORS)
    },
    body: JSON.stringify({ name: safeName, parents: [folderId] }),
  });
  const loc = res.headers.get("location");
  if (!res.ok || !loc) throw new HttpError(502, "Không tạo được phiên upload trên Drive");
  return { uploadUrl: loc };
}

/** Kiểm tra file thật sự nằm trong thư mục AILAB trước khi ghi vào DB. */
export async function verifyFile(id: string): Promise<DriveFile> {
  if (!/^[A-Za-z0-9_-]{6,200}$/.test(id)) throw new HttpError(400, "Mã file không hợp lệ");
  if (isMock()) {
    try {
      const meta = JSON.parse(await readFile(path.join(MOCK_DIR(), `${id}.json`), "utf8"));
      if (!meta.uploaded) throw new Error();
      return { id, name: meta.name, mimeType: meta.mimeType, size: meta.size };
    } catch {
      throw new HttpError(404, "Không tìm thấy file đã upload");
    }
  }
  const { token, folderId } = await accessToken();
  const res = await fetch(`${DRIVE}/files/${id}?fields=id,name,mimeType,size,parents`, { headers: { Authorization: `Bearer ${token}` } });
  const j = await res.json();
  if (!res.ok || !(j.parents ?? []).includes(folderId)) throw new HttpError(404, "File không nằm trong thư mục AILAB");
  return { id: j.id, name: j.name, mimeType: j.mimeType, size: Number(j.size ?? 0) };
}

/** Mock: nhận dữ liệu file từ trình duyệt. */
export async function mockReceive(id: string, data: Buffer) {
  if (!isMock()) throw new HttpError(404, "Không có");
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) throw new HttpError(400, "id không hợp lệ");
  const metaPath = path.join(MOCK_DIR(), `${id}.json`);
  const meta = JSON.parse(await readFile(metaPath, "utf8").catch(() => "null"));
  if (!meta || meta.uploaded) throw new HttpError(404, "Phiên upload không tồn tại");
  if (data.length !== meta.size) throw new HttpError(400, "Kích thước file không khớp");
  await writeFile(path.join(MOCK_DIR(), `${id}.bin`), data);
  await writeFile(metaPath, JSON.stringify({ ...meta, uploaded: true }));
  return { id, name: meta.name, mimeType: meta.mimeType, size: meta.size };
}

// ---------- Đọc / xoá ----------
/** Trả về Response stream nội dung file (hỗ trợ Range cho video). */
export async function openFile(id: string, mimeType: string, range: string | null): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": mimeType, "Cache-Control": "private, max-age=300", "Accept-Ranges": "bytes" };
  if (isMock()) {
    const p = path.join(MOCK_DIR(), `${id}.bin`);
    const buf = await readFile(p).catch(() => null);
    if (!buf) return new Response("Không tìm thấy", { status: 404 });
    const m = range?.match(/bytes=(\d+)-(\d*)/);
    if (m) {
      const start = Number(m[1]);
      const end = m[2] ? Math.min(Number(m[2]), buf.length - 1) : buf.length - 1;
      return new Response(new Uint8Array(buf.subarray(start, end + 1)), {
        status: 206,
        headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${buf.length}`, "Content-Length": String(end - start + 1) },
      });
    }
    return new Response(new Uint8Array(buf), { headers: { ...headers, "Content-Length": String(buf.length) } });
  }
  const { token } = await accessToken();
  const res = await fetch(`${DRIVE}/files/${id}?alt=media`, {
    headers: { Authorization: `Bearer ${token}`, ...(range ? { Range: range } : {}) },
  });
  if (!res.ok && res.status !== 206) return new Response("Không đọc được file trên Drive", { status: 502 });
  for (const h of ["content-length", "content-range"]) {
    const v = res.headers.get(h);
    if (v) headers[h] = v;
  }
  return new Response(res.body, { status: res.status, headers });
}

/** Đọc toàn bộ file (dùng để gửi ảnh cho Claude). */
export async function readBytes(id: string, maxBytes: number): Promise<Buffer | null> {
  if (isMock()) {
    const p = path.join(MOCK_DIR(), `${id}.bin`);
    const s = await stat(p).catch(() => null);
    if (!s || s.size > maxBytes) return null;
    return readFile(p);
  }
  const { token } = await accessToken();
  const res = await fetch(`${DRIVE}/files/${id}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.length > maxBytes ? null : buf;
}

export async function deleteFile(id: string) {
  if (isMock()) {
    await unlink(path.join(MOCK_DIR(), `${id}.bin`)).catch(() => {});
    await unlink(path.join(MOCK_DIR(), `${id}.json`)).catch(() => {});
    return;
  }
  const { token } = await accessToken();
  await fetch(`${DRIVE}/files/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
}

export async function quota(): Promise<{ used: number; limit: number | null } | null> {
  if (isMock()) return null;
  try {
    const { token } = await accessToken();
    const res = await fetch(`${DRIVE}/about?fields=storageQuota`, { headers: { Authorization: `Bearer ${token}` } });
    const j = await res.json();
    return { used: Number(j.storageQuota?.usage ?? 0), limit: j.storageQuota?.limit ? Number(j.storageQuota.limit) : null };
  } catch {
    return null;
  }
}
