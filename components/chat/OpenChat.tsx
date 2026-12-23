"use client";
import Link from "next/link";
import { isPhone, openChatPanel } from "@/lib/client";

/** Máy tính: mở bong bóng chat. Điện thoại: sang trang Chat như cũ. */
export default function OpenChat({ className, children }: { className?: string; children: React.ReactNode }) {
  return <Link href="/chat" className={className} onClick={(e) => { if (!isPhone() && !e.ctrlKey && !e.metaKey) { e.preventDefault(); openChatPanel(); } }}>{children}</Link>;
}
