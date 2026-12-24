"use client";
import { useState } from "react";
import CostTab from "./CostTab";
import MembersTab from "./MembersTab";
import SecurityTab from "./SecurityTab";
import ConnectTab from "./ConnectTab";
import LogTab from "./LogTab";
import { useT } from "@/components/I18n";

const OWNER_TABS = [
  { id: "cost", label: "Chi phí AI" },
  { id: "members", label: "Thành viên" },
  { id: "security", label: "Bảo mật" },
  { id: "connect", label: "Kết nối" },
  { id: "log", label: "Nhật ký" },
];

export default function SettingsTabs({ owner, initial, env }: { owner: boolean; initial?: string; env: Record<string, boolean> | null }) {
  const { t: tr } = useT();
  const tabs = owner ? OWNER_TABS : [{ id: "security", label: "Bảo mật" }];
  const [tab, setTab] = useState(tabs.some((t) => t.id === initial) ? initial! : tabs[0].id);
  return (
    <>
      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>{tr(t.label)}</button>
        ))}
      </div>
      {tab === "cost" && <CostTab />}
      {tab === "members" && <MembersTab />}
      {tab === "security" && <SecurityTab />}
      {tab === "connect" && env && <ConnectTab env={env} />}
      {tab === "log" && <LogTab />}
    </>
  );
}
