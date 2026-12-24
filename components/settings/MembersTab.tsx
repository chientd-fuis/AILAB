"use client";
import { useEffect, useState } from "react";
import { api, apiStep, errMsg, fmtTime } from "@/lib/client";
import { useT } from "@/components/I18n";

type Member = {
  id: string; name: string; email: string; role: "owner" | "member"; status: "active" | "locked";
  perms: { canSchedule?: boolean; canUseAi?: boolean; aiDailyQuota?: number };
  totpEnabled: boolean; lastSeenAt: string | null;
};
type Invite = { id: string; note: string | null; createdAt: string; expiresAt: string; status: string };

export default function MembersTab() {
  const { t, locale } = useT();
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [note, setNote] = useState("");
  const [link, setLink] = useState("");
  const [temp, setTemp] = useState<{ name: string; password: string } | null>(null);
  const [err, setErr] = useState("");

  async function load() {
    const [m, i] = await Promise.all([api("/api/members"), api("/api/invites")]);
    setMembers(m.members); setInvites(i.invites);
  }
  useEffect(() => { load().catch((e) => setErr(errMsg(e))); }, []);

  async function run(fn: () => Promise<unknown>) {
    setErr("");
    try { await fn(); await load(); } catch (e) { setErr(errMsg(e)); }
  }

  const createInvite = () => run(async () => {
    const r = await apiStep("/api/invites", { method: "POST", json: { note } });
    setLink(r.url); setNote("");
  });
  const resetPassword = (m: Member) => run(async () => {
    setTemp(null);
    const r = await apiStep("/api/members", { method: "POST", json: { action: "reset-password", id: m.id } });
    setTemp({ name: m.name, password: r.password });
  });
  const update = (m: Member, patch: Partial<Member>) =>
    run(() => apiStep("/api/members", { method: "PATCH", json: { id: m.id, status: patch.status, perms: patch.perms } }));

  return (
    <div className="stack" style={{ gap: 16 }}>
      {err && <div className="error">{err}</div>}
      <section className="card">
        <h2>{t("Mời thành viên")}</h2>
        <p className="muted" style={{ margin: 0 }}>{t("Link dùng một lần, hết hạn sau 48 giờ. Gửi link cho thành viên qua Telegram hoặc tin nhắn.")}</p>
        <div className="row">
          <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder={t("Ghi chú (ví dụ: Linh – thiết kế)")} aria-label={t("Ghi chú lời mời")} value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn primary" onClick={createInvite}>{t("Tạo link mời")}</button>
        </div>
        {link && (
          <div className="success stack" style={{ gap: 8 }}>
            <span>{t("Link mời (chỉ hiện một lần):")}</span>
            <code className="mono" style={{ wordBreak: "break-all" }}>{link}</code>
            <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => navigator.clipboard.writeText(link)}>{t("Copy link")}</button>
          </div>
        )}
        {invites.length > 0 && (
          <div className="scroll-x"><table className="t">
            <thead><tr><th>{t("GHI CHÚ")}</th><th>{t("TẠO LÚC")}</th><th>{t("HẾT HẠN")}</th><th>{t("TRẠNG THÁI")}</th><th></th></tr></thead>
            <tbody>{invites.map((i) => (
              <tr key={i.id}>
                <td>{i.note || "—"}</td><td className="mono">{fmtTime(i.createdAt, locale)}</td><td className="mono">{fmtTime(i.expiresAt, locale)}</td>
                <td><span className={`badge ${i.status === "open" ? "accent" : i.status === "used" ? "ok" : ""}`}>{i.status === "open" ? t("ĐANG MỞ") : i.status === "used" ? t("ĐÃ DÙNG") : i.status === "revoked" ? t("ĐÃ HUỶ") : t("HẾT HẠN")}</span></td>
                <td>{i.status === "open" && <button className="btn sm danger" onClick={() => run(() => apiStep(`/api/invites?id=${i.id}`, { method: "DELETE" }))}>{t("Huỷ")}</button>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>

      <section className="card">
        <h2>{t("Thành viên và quyền")}</h2>
        <p className="muted" style={{ margin: 0 }}>{t("Mặc định thành viên chỉ gửi input và duyệt bài. Bật thêm quyền cho từng người. (Quyền lập lịch và dùng AI có hiệu lực từ giai đoạn 2.)")}</p>
        {temp && (
          <div className="success stack" style={{ gap: 8 }}>
            <span>{t("Mật khẩu mới của {name} (chỉ hiện một lần). Nhắc họ đổi lại sau khi đăng nhập.", { name: temp.name })}</span>
            <code className="mono" style={{ wordBreak: "break-all" }}>{temp.password}</code>
            <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => navigator.clipboard.writeText(temp.password)}>{t("Copy mật khẩu")}</button>
          </div>
        )}
        <div className="scroll-x"><table className="t">
          <thead><tr><th>{t("NGƯỜI")}</th><th>{t("VAI TRÒ")}</th><th>{t("LẬP LỊCH")}</th><th>{t("SỬA BẰNG AI")}</th><th>{t("LƯỢT AI/NGÀY")}</th><th>{t("LẦN CUỐI")}</th><th></th></tr></thead>
          <tbody>{members.map((m) => (
            <tr key={m.id}>
              <td><b>{m.name}</b><br /><span className="muted">{m.email}</span><br /><span className="muted" style={{ fontSize: 12 }}>{m.totpEnabled ? t("2FA đang bật") : t("Chưa bật 2FA")}</span></td>
              <td>{m.role === "owner" ? <span className="badge accent">{t("CHỦ")}</span> : m.status === "locked" ? <span className="badge bad">{t("ĐÃ KHOÁ")}</span> : <span className="badge">{t("THÀNH VIÊN")}</span>}</td>
              {m.role === "owner" ? <td colSpan={3} className="muted">{t("Toàn quyền")}</td> : (
                <>
                  <td><input type="checkbox" aria-label={t("Cho {name} lập lịch", { name: m.name })} checked={!!m.perms.canSchedule} onChange={(e) => update(m, { perms: { ...m.perms, canSchedule: e.target.checked } })} /></td>
                  <td><input type="checkbox" aria-label={t("Cho {name} sửa bằng AI", { name: m.name })} checked={!!m.perms.canUseAi} onChange={(e) => update(m, { perms: { ...m.perms, canUseAi: e.target.checked } })} /></td>
                  <td><input className="input" style={{ width: 80 }} type="number" min={0} max={500} aria-label={t("Lượt AI mỗi ngày của {name}", { name: m.name })} defaultValue={m.perms.aiDailyQuota ?? 0}
                    onBlur={(e) => Number(e.target.value) !== (m.perms.aiDailyQuota ?? 0) && update(m, { perms: { ...m.perms, aiDailyQuota: Number(e.target.value) } })} /></td>
                </>
              )}
              <td className="mono">{fmtTime(m.lastSeenAt, locale)}</td>
              <td>{m.role !== "owner" && (
                <div className="row" style={{ flexWrap: "nowrap" }}>
                  <button className="btn sm" onClick={() => update(m, { status: m.status === "locked" ? "active" : "locked" })}>{m.status === "locked" ? t("Mở khoá") : t("Khoá")}</button>
                  <button className="btn sm" onClick={() => confirm(t("Cấp mật khẩu mới cho {name}? Mật khẩu cũ và các phiên đang mở sẽ hết hiệu lực.", { name: m.name })) && resetPassword(m)}>{t("Cấp mật khẩu")}</button>
                  <button className="btn sm danger" onClick={() => confirm(t("Xoá {name}?", { name: m.name })) && run(() => apiStep(`/api/members?id=${m.id}`, { method: "DELETE" }))}>{t("Xoá")}</button>
                </div>
              )}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>
    </div>
  );
}
