"use client";
import { useEffect, useState } from "react";
import { api, apiStep, errMsg, fmtTime } from "@/lib/client";

type Member = {
  id: string; name: string; email: string; role: "owner" | "member"; status: "active" | "locked";
  perms: { canSchedule?: boolean; canUseAi?: boolean; aiDailyQuota?: number };
  totpEnabled: boolean; lastSeenAt: string | null;
};
type Invite = { id: string; note: string | null; createdAt: string; expiresAt: string; status: string };

export default function MembersTab() {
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
        <h2>Mời thành viên</h2>
        <p className="muted" style={{ margin: 0 }}>Link dùng một lần, hết hạn sau 48 giờ. Gửi link cho thành viên qua Telegram hoặc tin nhắn.</p>
        <div className="row">
          <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="Ghi chú (ví dụ: Linh – thiết kế)" aria-label="Ghi chú lời mời" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn primary" onClick={createInvite}>Tạo link mời</button>
        </div>
        {link && (
          <div className="success stack" style={{ gap: 8 }}>
            <span>Link mời (chỉ hiện một lần):</span>
            <code className="mono" style={{ wordBreak: "break-all" }}>{link}</code>
            <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => navigator.clipboard.writeText(link)}>Copy link</button>
          </div>
        )}
        {invites.length > 0 && (
          <div className="scroll-x"><table className="t">
            <thead><tr><th>GHI CHÚ</th><th>TẠO LÚC</th><th>HẾT HẠN</th><th>TRẠNG THÁI</th><th></th></tr></thead>
            <tbody>{invites.map((i) => (
              <tr key={i.id}>
                <td>{i.note || "—"}</td><td className="mono">{fmtTime(i.createdAt)}</td><td className="mono">{fmtTime(i.expiresAt)}</td>
                <td><span className={`badge ${i.status === "open" ? "accent" : i.status === "used" ? "ok" : ""}`}>{i.status === "open" ? "ĐANG MỞ" : i.status === "used" ? "ĐÃ DÙNG" : i.status === "revoked" ? "ĐÃ HUỶ" : "HẾT HẠN"}</span></td>
                <td>{i.status === "open" && <button className="btn sm danger" onClick={() => run(() => apiStep(`/api/invites?id=${i.id}`, { method: "DELETE" }))}>Huỷ</button>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>

      <section className="card">
        <h2>Thành viên và quyền</h2>
        <p className="muted" style={{ margin: 0 }}>Mặc định thành viên chỉ gửi input và duyệt bài. Bật thêm quyền cho từng người. (Quyền lập lịch và dùng AI có hiệu lực từ giai đoạn 2.)</p>
        {temp && (
          <div className="success stack" style={{ gap: 8 }}>
            <span>Mật khẩu mới của {temp.name} (chỉ hiện một lần). Nhắc họ đổi lại sau khi đăng nhập.</span>
            <code className="mono" style={{ wordBreak: "break-all" }}>{temp.password}</code>
            <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => navigator.clipboard.writeText(temp.password)}>Copy mật khẩu</button>
          </div>
        )}
        <div className="scroll-x"><table className="t">
          <thead><tr><th>NGƯỜI</th><th>VAI TRÒ</th><th>LẬP LỊCH</th><th>SỬA BẰNG AI</th><th>LƯỢT AI/NGÀY</th><th>LẦN CUỐI</th><th></th></tr></thead>
          <tbody>{members.map((m) => (
            <tr key={m.id}>
              <td><b>{m.name}</b><br /><span className="muted">{m.email}</span><br /><span className="muted" style={{ fontSize: 12 }}>{m.totpEnabled ? "2FA đang bật" : "Chưa bật 2FA"}</span></td>
              <td>{m.role === "owner" ? <span className="badge accent">CHỦ</span> : m.status === "locked" ? <span className="badge bad">ĐÃ KHOÁ</span> : <span className="badge">THÀNH VIÊN</span>}</td>
              {m.role === "owner" ? <td colSpan={3} className="muted">Toàn quyền</td> : (
                <>
                  <td><input type="checkbox" aria-label={`Cho ${m.name} lập lịch`} checked={!!m.perms.canSchedule} onChange={(e) => update(m, { perms: { ...m.perms, canSchedule: e.target.checked } })} /></td>
                  <td><input type="checkbox" aria-label={`Cho ${m.name} sửa bằng AI`} checked={!!m.perms.canUseAi} onChange={(e) => update(m, { perms: { ...m.perms, canUseAi: e.target.checked } })} /></td>
                  <td><input className="input" style={{ width: 80 }} type="number" min={0} max={500} aria-label={`Lượt AI mỗi ngày của ${m.name}`} defaultValue={m.perms.aiDailyQuota ?? 0}
                    onBlur={(e) => Number(e.target.value) !== (m.perms.aiDailyQuota ?? 0) && update(m, { perms: { ...m.perms, aiDailyQuota: Number(e.target.value) } })} /></td>
                </>
              )}
              <td className="mono">{fmtTime(m.lastSeenAt)}</td>
              <td>{m.role !== "owner" && (
                <div className="row" style={{ flexWrap: "nowrap" }}>
                  <button className="btn sm" onClick={() => update(m, { status: m.status === "locked" ? "active" : "locked" })}>{m.status === "locked" ? "Mở khoá" : "Khoá"}</button>
                  <button className="btn sm" onClick={() => confirm(`Cấp mật khẩu mới cho ${m.name}? Mật khẩu cũ và các phiên đang mở sẽ hết hiệu lực.`) && resetPassword(m)}>Cấp mật khẩu</button>
                  <button className="btn sm danger" onClick={() => confirm(`Xoá ${m.name}?`) && run(() => apiStep(`/api/members?id=${m.id}`, { method: "DELETE" }))}>Xoá</button>
                </div>
              )}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>
    </div>
  );
}
