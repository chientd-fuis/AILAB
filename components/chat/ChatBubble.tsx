"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import ChatView from "./ChatView";
import { useT } from "@/components/I18n";

/** Nút tròn góc phải, bấm thì mở khung chat bên phải. Đóng khung không làm mất cuộc chat hay câu đang trả lời. */
export default function ChatBubble() {
  const path = usePathname();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false); // chỉ tải khi mở lần đầu
  const full = path === "/chat";
  // Trang repo đã có khung chat riêng ở đúng góc này; vẫn mở được từ thanh trạng thái.
  const hideFab = full || /^\/code\/(?!paste)/.test(path);

  useEffect(() => {
    const show = () => { setUsed(true); setOpen((v) => !v); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("ailab:chat", show);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("ailab:chat", show); window.removeEventListener("keydown", esc); };
  }, []);

  if (full) return null;
  return (
    <>
      {used && (
        <aside className="card chat-pop" style={open ? undefined : { display: "none" }} role="dialog" aria-label={t("Chat với Claude")}>
          <ChatView onClose={() => setOpen(false)} />
        </aside>
      )}
      {!open && !hideFab && (
        <button className="fab" aria-label={t("Chat với Claude")} title={t("Chat với Claude")} onClick={() => { setUsed(true); setOpen(true); }}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" /><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" strokeLinecap="round" strokeWidth="2.6" /></svg>
        </button>
      )}
    </>
  );
}
