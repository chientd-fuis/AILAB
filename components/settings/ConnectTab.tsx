"use client";
import { useEffect, useState } from "react";
import { api, apiStep, errMsg } from "@/lib/client";
import { useT } from "@/components/I18n";

const ROWS: { key: string; label: string; phase: string }[] = [
  { key: "anthropic", label: "Claude API key", phase: "GĐ1" },
  { key: "telegram", label: "Telegram bot token", phase: "GĐ1" },
  { key: "telegramGroup", label: "Telegram – nhóm chung", phase: "GĐ1" },
  { key: "telegramOwner", label: "Telegram – chat riêng của chủ", phase: "GĐ1" },
  { key: "resend", label: "Email (Resend)", phase: "GĐ1" },
  { key: "google", label: "Google Drive (OAuth client)", phase: "GĐ2" },
  { key: "github", label: "GitHub token", phase: "GĐ3" },
  { key: "vercel", label: "Vercel token", phase: "GĐ3" },
  { key: "meta", label: "Facebook (Meta app)", phase: "GĐ4" },
  { key: "tiktok", label: "TikTok app", phase: "GĐ4" },
  { key: "qstash", label: "Upstash QStash", phase: "GĐ4" },
  { key: "cron", label: "CRON_SECRET (cron dự phòng)", phase: "GĐ4" },
];

const DRIVE_MSG: Record<string, [string, string]> = {
  ok: ["success", "Đã kết nối Google Drive."],
  denied: ["error", "Bạn đã từ chối quyền truy cập Google Drive."],
  error: ["error", "Kết nối Google Drive thất bại. Kiểm tra GOOGLE_CLIENT_ID/SECRET và redirect URI."],
  missing: ["error", "Chưa đặt GOOGLE_CLIENT_ID trong biến môi trường."],
  stepup: ["notice", "Kết nối Drive cần xác nhận 2FA trước. Bấm nút kết nối lần nữa."],
};

function DriveCard() {
  const { t } = useT();
  const [s, setS] = useState<{ mode: string; connected: boolean; email: string | null; configured: boolean; quota: { used: number; limit: number | null } | null } | null>(null);
  const [err, setErr] = useState("");
  // Đọc query sau khi mount để HTML server và client khớp nhau
  const [flag, setFlag] = useState<string | null>(null);
  useEffect(() => { setFlag(new URLSearchParams(window.location.search).get("drive")); }, []);
  const load = () => api("/api/settings/drive").then(setS).catch((e) => setErr(errMsg(e)));
  useEffect(() => { load(); }, []);

  async function connect() {
    setErr("");
    try {
      // Kiểm tra 2FA gần đây trước khi rời trang sang Google
      await apiStep("/api/auth/stepup", { method: "POST", json: {} });
      window.location.href = "/api/settings/drive/connect";
    } catch (e) { setErr(errMsg(e)); }
  }
  async function disconnect() {
    if (!confirm(t("Ngắt kết nối Google Drive? File đã lưu vẫn còn trên Drive."))) return;
    try { await apiStep("/api/settings/drive", { method: "DELETE" }); load(); } catch (e) { setErr(errMsg(e)); }
  }
  const gb = (n: number) => (n / 1024 ** 3).toFixed(1);
  const pct = s?.quota?.limit ? Math.round((s.quota.used / s.quota.limit) * 100) : null;

  return (
    <section className="card">
      <h2>{t("Google Drive · lưu ảnh, video")}</h2>
      {flag && DRIVE_MSG[flag] && <div className={DRIVE_MSG[flag][0]}>{t(DRIVE_MSG[flag][1])}</div>}
      {!s ? <span className="muted">{t("Đang tải…")}</span> : s.mode === "mock" ? (
        <div className="notice">{t("Đang chạy chế độ giả lập (DRIVE_MOCK=1): file lưu trên máy chủ, không lên Google Drive. Chỉ dùng để thử.")}</div>
      ) : s.connected ? (
        <>
          <span className="badge ok" style={{ alignSelf: "flex-start" }}>{t("ĐÃ KẾT NỐI · {email}", { email: s.email ?? "Google" })}</span>
          {s.quota && (
            <div className="stack" style={{ gap: 6 }}>
              <div className="row between" style={{ fontSize: 14 }}><span>{t("Dung lượng Drive")}</span><span className="mono">{gb(s.quota.used)} / {s.quota.limit ? gb(s.quota.limit) : "∞"} GB</span></div>
              {pct != null && <div className={`bar ${pct >= 90 ? "bad" : pct >= 80 ? "warn" : ""}`}><div style={{ width: `${pct}%` }} /></div>}
              {pct != null && pct >= 80 && <span style={{ color: "var(--warn)", fontSize: 13 }}>{t("Drive sắp đầy. Dọn file cũ hoặc nâng gói Google One.")}</span>}
            </div>
          )}
          <button className="btn danger sm" style={{ alignSelf: "flex-start" }} onClick={disconnect}>{t("Ngắt kết nối")}</button>
        </>
      ) : (
        <>
          <p className="muted" style={{ margin: 0 }}>{t("AILAB chỉ truy cập các file do chính nó tạo trong thư mục AILAB trên Drive của bạn.")}</p>
          <button className="btn primary" style={{ alignSelf: "flex-start" }} disabled={!s.configured} onClick={connect}>{t("Kết nối Google Drive")}</button>
          {!s.configured && <span className="muted" style={{ fontSize: 13 }}>{t("Cần đặt GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET trước (README mục 7).")}</span>}
        </>
      )}
      {err && <div className="error">{err}</div>}
    </section>
  );
}

const PLAT_MSG: Record<string, [string, string]> = {
  ok: ["success", "Đã kết nối."],
  denied: ["error", "Bạn đã từ chối cấp quyền."],
  error: ["error", "Kết nối thất bại. Kiểm tra App ID/Secret và Redirect URI (README mục 13)."],
  missing: ["error", "Chưa đặt biến môi trường cho nền tảng này."],
  stepup: ["notice", "Cần xác nhận 2FA trước. Bấm nút kết nối lần nữa."],
  nopage: ["notice", "Tài khoản Facebook này chưa quản lý Fanpage nào (hoặc bạn chưa chọn Page khi cấp quyền)."],
};
type PAcc = { id: string; platform: "facebook" | "tiktok"; name: string; active: boolean; status: string; lastError?: string | null };

function PlatformsCard() {
  const { t } = useT();
  const [d, setD] = useState<{ accounts: PAcc[]; config: { facebook: boolean; tiktok: boolean; qstash: boolean; cron: boolean; mock: boolean } } | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState<URLSearchParams | null>(null);
  useEffect(() => { setQ(new URLSearchParams(window.location.search)); }, []);
  const fb = q?.get("fb"), tt = q?.get("tt");
  const load = () => api("/api/platforms").then(setD).catch((e) => setErr(errMsg(e)));
  useEffect(() => { load(); }, []);

  async function connect(p: "facebook" | "tiktok") {
    setErr("");
    try { await apiStep("/api/auth/stepup", { method: "POST", json: {} }); window.location.href = `/api/platforms/${p}/connect`; }
    catch (e) { setErr(errMsg(e)); }
  }
  async function toggle(a: PAcc) {
    try { await api(`/api/platforms/${a.id}`, { method: "PATCH", json: { active: !a.active } }); load(); } catch (e) { setErr(errMsg(e)); }
  }
  async function remove(a: PAcc) {
    if (!confirm(t("Gỡ {name}? Các bài chưa đăng của tài khoản này sẽ bị huỷ.", { name: a.name }))) return;
    try { await apiStep(`/api/platforms/${a.id}`, { method: "DELETE" }); load(); } catch (e) { setErr(errMsg(e)); }
  }
  const list = (p: "facebook" | "tiktok") => d?.accounts.filter((a) => a.platform === p) ?? [];
  const row = (a: PAcc) => (
    <tr key={a.id}>
      <td>{a.name}</td>
      <td>{a.status === "error" ? <span className="badge bad" title={a.lastError ?? ""}>{t("mất kết nối")}</span> : <span className="badge ok">{t("ổn")}</span>}</td>
      <td><label className="row" style={{ fontSize: 13 }}><input type="checkbox" checked={a.active} onChange={() => toggle(a)} /> {t("Dùng khi đăng")}</label></td>
      <td><button className="btn sm danger" onClick={() => remove(a)}>{t("Gỡ")}</button></td>
    </tr>
  );
  return (
    <section className="card">
      <h2>{t("Nền tảng đăng bài")}</h2>
      {d?.config.mock && <div className="notice">{t("Đang chạy giả lập (PUBLISH_MOCK=1): không đăng lên Facebook/TikTok thật.")}</div>}
      {fb && PLAT_MSG[fb] && <div className={PLAT_MSG[fb][0]}>Facebook: {t(PLAT_MSG[fb][1])}{fb === "ok" && q?.get("n") ? ` (${q.get("n")} Fanpage)` : ""}</div>}
      {tt && PLAT_MSG[tt] && <div className={PLAT_MSG[tt][0]}>TikTok: {t(PLAT_MSG[tt][1])}</div>}
      {err && <div className="error">{err}</div>}
      {!d ? <span className="muted">{t("Đang tải…")}</span> : (
        <>
          <div className="row between"><b>Facebook Fanpage</b><button className="btn sm primary" disabled={!d.config.facebook} onClick={() => connect("facebook")}>{list("facebook").length ? t("Kết nối lại / thêm Page") : t("Kết nối Facebook")}</button></div>
          {!d.config.facebook && <span className="muted" style={{ fontSize: 13 }}>{t("Cần META_APP_ID và META_APP_SECRET (README mục 13).")}</span>}
          {list("facebook").length > 0 && <div className="scroll-x"><table className="t"><tbody>{list("facebook").map(row)}</tbody></table></div>}
          <div className="row between" style={{ marginTop: 8 }}><b>TikTok</b><button className="btn sm primary" disabled={!d.config.tiktok} onClick={() => connect("tiktok")}>{list("tiktok").length ? t("Kết nối lại") : t("Kết nối TikTok")}</button></div>
          <span className="muted" style={{ fontSize: 13 }}>{d.config.tiktok ? t("AILAB gửi video vào hộp thư TikTok làm bản nháp; bạn bấm đăng trong app.") : t("Chưa đặt TIKTOK_CLIENT_KEY/SECRET. Vẫn dùng được chế độ nhắc đăng tay.")}</span>
          {list("tiktok").length > 0 && <div className="scroll-x"><table className="t"><tbody>{list("tiktok").map(row)}</tbody></table></div>}
          <div className="row" style={{ gap: 8, marginTop: 8, fontSize: 13 }}>
            <span className={`badge ${d.config.qstash ? "ok" : "warn"}`}>QStash {d.config.qstash ? t("bật") : t("chưa đặt")}</span>
            <span className={`badge ${d.config.cron ? "ok" : "warn"}`}>{t("Cron dự phòng")} {d.config.cron ? t("bật") : t("chưa đặt")}</span>
            <span className="muted">{t("Facebook tự đăng đúng giờ. Nhắc TikTok đúng giờ cần QStash; thiếu QStash thì nhắc khi có người mở AILAB hoặc lúc 0h.")}</span>
          </div>
        </>
      )}
    </section>
  );
}

type WStatus = {
  mode: "api" | "worker"; installed: boolean; name: string | null; createdAt: string | null; appUrl: string; apiKeyForMembers: boolean;
  seen: { at: string; host?: string; version?: string; claude?: string } | null;
  stats: Record<string, number>;
  recent: { id: string; status: string; feature: string; model: string; error: string | null; durationMs: number | null; createdAt: string }[];
};
const JOB_LABEL: Record<string, [string, string]> = { queued: ["đang chờ", "warn"], running: ["đang chạy", "warn"], done: ["xong", "ok"], failed: ["lỗi", "bad"], canceled: ["huỷ", ""] };

function WorkerCard() {
  const { t } = useT();
  const [s, setS] = useState<WStatus | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [test, setTest] = useState<string>("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const load = () => api("/api/settings/worker").then(setS).catch((e) => setErr(errMsg(e)));
  useEffect(() => { load(); }, []);

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key); setErr("");
    try { await fn(); await load(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(null); }
  }
  const newToken = () => run("token", async () => {
    if (s?.installed && !confirm(t("Tạo token mới sẽ làm máy đang cài ngừng nhận việc cho tới khi bạn chạy lại install.ps1 với token mới. Tiếp tục?"))) return;
    const r = await apiStep("/api/settings/worker", { method: "POST", json: { action: "token", name: "Máy Windows" } });
    setToken(r.token);
  });
  const setMode = (mode: "api" | "worker") => run("mode", () => apiStep("/api/settings/worker", { method: "POST", json: { action: "mode", mode } }));
  const revoke = () => confirm(t("Thu hồi token? Máy tại nhà sẽ ngừng nhận việc và AILAB quay về dùng API key.")) && run("revoke", async () => { await apiStep("/api/settings/worker", { method: "DELETE" }); setToken(null); });
  const runTest = () => run("test", async () => { setTest(""); const r = await api("/api/settings/worker", { method: "POST", json: { action: "test" } }); setTest(t("Máy tại nhà trả lời “{text}” sau {s} giây.", { text: r.text.trim().slice(0, 40), s: (r.ms / 1000).toFixed(1) })); });

  const seenAgo = s?.seen ? Math.round((Date.now() - new Date(s.seen.at).getTime()) / 60000) : null;
  const cmd = token && s ? `powershell -ExecutionPolicy Bypass -File .\\worker\\install.ps1 -Url ${s.appUrl} -Token ${token}` : "";
  const adminNote = t("Bấm chuột phải PowerShell → {admin}, cd tới thư mục mã nguồn AILAB rồi chạy (sẽ hỏi mật khẩu Windows một lần):").split("{admin}");

  return (
    <section className="card">
      <h2>{t("Máy chạy AI tại nhà (gói Claude Pro/Max)")}</h2>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        {t("AILAB xếp việc AI vào hàng đợi; máy Windows của bạn (Claude Code đã đăng nhập gói subscription) nhận việc, chạy rồi gửi kết quả về. Không tốn tiền API, nhưng máy phải bật và tính vào giới hạn lượt của gói.")}
      </p>
      {err && <div className="error" role="alert">{err}</div>}
      {!s ? <span className="muted">{t("Đang tải…")}</span> : (
        <>
          <div className="row" style={{ gap: 8 }}>
            <span className="muted" style={{ fontSize: 14 }}>{t("AI đang chạy bằng:")}</span>
            <div className="vtabs" role="radiogroup" aria-label={t("Nguồn AI")}>
              <button role="radio" aria-checked={s.mode === "api"} className={s.mode === "api" ? "on" : ""} disabled={busy === "mode"} onClick={() => s.mode !== "api" && setMode("api")}>API key</button>
              <button role="radio" aria-checked={s.mode === "worker"} className={s.mode === "worker" ? "on" : ""} disabled={busy === "mode" || !s.installed} onClick={() => s.mode !== "worker" && setMode("worker")}>{t("Máy tại nhà")}</button>
            </div>
          </div>
          {s.mode === "worker" && (
            <div className="notice" style={{ fontSize: 13 }}>
              {t("Thành viên {who}. Chat AI trả lời cả câu một lần, không hiện từng chữ. Ảnh đính kèm chưa gửi được cho Claude.", { who: s.apiKeyForMembers ? "dùng AI qua API key (tính tiền như cũ)" : "không dùng được AI ở chế độ này (gói Claude là của riêng bạn)" })}
            </div>
          )}

          <table className="t"><tbody>
            <tr><td className="muted">{t("Trạng thái")}</td><td>{!s.installed ? <span className="badge">{t("chưa cài")}</span> : seenAgo === null ? <span className="badge warn">{t("chưa thấy máy kết nối")}</span> : <span className={`badge ${seenAgo < 45 ? "ok" : "warn"}`}>{t("thấy lần cuối {when}", { when: seenAgo < 1 ? "vừa xong" : t("{n} phút trước", { n: seenAgo }) })}</span>}</td></tr>
            {s.seen?.host && <tr><td className="muted">{t("Máy")}</td><td className="mono">{s.seen.host} · worker {s.seen.version ?? "?"} · {s.seen.claude || "claude ?"}</td></tr>}
            <tr><td className="muted">{t("7 ngày qua")}</td><td>{["done", "failed", "canceled"].map((k) => `${s.stats[k] ?? 0} ${t(JOB_LABEL[k][0])}`).join(" · ")}</td></tr>
          </tbody></table>
          <span className="muted" style={{ fontSize: 12 }}>{t("Máy chỉ báo “còn sống” mỗi 30 phút để database được nghỉ, nên “thấy lần cuối” có thể lệch. Bấm “Gửi việc thử” để kiểm tra thật.")}</span>

          {token && (
            <div className="stack" style={{ gap: 8, padding: 12, border: "1px solid rgba(34,227,255,.5)", borderRadius: 10 }}>
              <b style={{ fontSize: 14 }}>{t("Token mới (chỉ hiện một lần)")}</b>
              <code className="mono" style={{ wordBreak: "break-all", fontSize: 12 }}>{token}</code>
              <span style={{ fontSize: 13 }}>
                <b>{t("Nên dùng:")}</b> {t("chạy cả khi máy vừa khởi động mà chưa ai đăng nhập, và không cho máy ngủ khi cắm điện.")}
                {" "}{adminNote[0]}<i>Run as administrator</i>{adminNote[1]}
              </span>
              <pre className="logbox" style={{ margin: 0 }}>{cmd} -AtStartup -KeepAwake</pre>
              <div className="row"><button className="btn sm primary" onClick={() => navigator.clipboard.writeText(`${cmd} -AtStartup -KeepAwake`)}>{t("Copy lệnh này")}</button></div>
              <span style={{ fontSize: 13 }}>{t("Hoặc bản đơn giản (PowerShell thường, chỉ chạy khi bạn đã đăng nhập Windows):")}</span>
              <pre className="logbox" style={{ margin: 0 }}>{cmd}</pre>
              <div className="row"><button className="btn sm" onClick={() => navigator.clipboard.writeText(cmd)}>{t("Copy lệnh")}</button><button className="btn sm" onClick={() => setToken(null)}>{t("Đã lưu, ẩn đi")}</button></div>
            </div>
          )}

          <div className="row">
            <button className="btn primary" disabled={busy === "token"} onClick={newToken}>{s.installed ? t("Tạo token mới") : t("Cài máy tại nhà")}</button>
            {s.installed && <button className="btn" disabled={busy === "test"} onClick={runTest}>{busy === "test" ? t("Đang chờ máy trả lời…") : t("Gửi việc thử")}</button>}
            {s.installed && <button className="btn danger" disabled={busy === "revoke"} onClick={revoke}>{t("Thu hồi")}</button>}
          </div>
          {test && <div className="success">{test}</div>}

          {s.recent.length > 0 && (
            <div className="scroll-x"><table className="t">
              <thead><tr><th>{t("VIỆC")}</th><th>MODEL</th><th>{t("TRẠNG THÁI")}</th><th>{t("THỜI GIAN")}</th></tr></thead>
              <tbody>{s.recent.map((j) => (
                <tr key={j.id}>
                  <td className="mono" style={{ fontSize: 12 }}>{j.feature}</td><td className="mono" style={{ fontSize: 12 }}>{j.model}</td>
                  <td><span className={`badge ${JOB_LABEL[j.status]?.[1] ?? ""}`} title={j.error ?? ""}>{JOB_LABEL[j.status] ? t(JOB_LABEL[j.status][0]) : j.status}</span>{j.error && <div className="muted" style={{ fontSize: 12 }}>{j.error.slice(0, 120)}</div>}</td>
                  <td className="mono" style={{ fontSize: 12 }}>{j.durationMs ? `${(j.durationMs / 1000).toFixed(1)}s` : "—"}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </>
      )}
    </section>
  );
}

export default function ConnectTab({ env }: { env: Record<string, boolean> }) {
  const { t } = useT();
  const [res, setRes] = useState<{ group: boolean; owner: boolean } | null>(null);
  const [err, setErr] = useState("");

  async function testTelegram() {
    setErr(""); setRes(null);
    try { setRes(await api("/api/telegram/test", { method: "POST", json: {} })); } catch (e) { setErr(errMsg(e)); }
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      {env.ownerPasswordLeft && <div className="notice">{t("OWNER_PASSWORD đang nằm trong biến môi trường của app. App không cần biến này (chỉ dùng khi chạy db:migrate), hãy xoá nó và deploy lại.")}</div>}
      <section className="card">
        <h2>{t("Trạng thái biến môi trường")}</h2>
        <p className="muted" style={{ margin: 0 }}>{t("Key chỉ nằm trên server; trang này chỉ cho biết đã đặt hay chưa. Hướng dẫn lấy key: README.md.")}</p>
        <div className="scroll-x"><table className="t">
          <thead><tr><th>{t("KẾT NỐI")}</th><th>{t("CẦN TỪ")}</th><th>{t("TRẠNG THÁI")}</th></tr></thead>
          <tbody>{ROWS.map((r) => (
            <tr key={r.key}><td>{t(r.label)}</td><td className="mono">{t(r.phase)}</td><td>{env[r.key] ? <span className="badge ok">{t("ĐÃ ĐẶT")}</span> : <span className="badge">{t("CHƯA ĐẶT")}</span>}</td></tr>
          ))}</tbody>
        </table></div>
      </section>
      <WorkerCard />
      <DriveCard />
      <PlatformsCard />
      <section className="card">
        <h2>{t("Kiểm tra Telegram")}</h2>
        <button className="btn" style={{ alignSelf: "flex-start" }} onClick={testTelegram}>{t("Gửi tin thử")}</button>
        {res && (
          <div className={res.group && res.owner ? "success" : "notice"}>
            {t("Nhóm chung: {group} · Chat riêng: {owner}", { group: res.group ? "đã gửi" : "lỗi hoặc chưa cấu hình", owner: res.owner ? "đã gửi" : "lỗi hoặc chưa cấu hình" })}
          </div>
        )}
        {err && <div className="error">{err}</div>}
      </section>
    </div>
  );
}
