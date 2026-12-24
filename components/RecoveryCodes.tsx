"use client";
import { useState } from "react";
import { useT } from "@/components/I18n";

export default function RecoveryCodes({ codes }: { codes: string[] }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  const text = codes.join("\n");
  return (
    <div className="stack">
      <div className="notice">{t("Lưu 10 mã này ở nơi an toàn (trình quản lý mật khẩu). Mỗi mã dùng được một lần khi quên mật khẩu. Mã chỉ hiện một lần.")}</div>
      <div className="codes">{codes.map((c) => <span key={c}>{c}</span>)}</div>
      <div className="row">
        <button type="button" className="btn sm" onClick={() => { navigator.clipboard.writeText(text); setCopied(true); }}>
          {copied ? t("Đã copy") : "Copy"}
        </button>
        <a className="btn sm" download="ailab-recovery-codes.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}>{t("Tải file .txt")}</a>
      </div>
    </div>
  );
}
