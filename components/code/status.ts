import { makeT, type T } from "@/lib/i18n";

const vi = makeT("vi");

/** Trạng thái deploy Vercel / lần chạy Actions → nhãn và màu. Nhãn là chữ tiếng Việt (khoá từ điển): gọi t(label) khi hiện. */
export function deployState(s: string): { label: string; cls: "ok" | "bad" | "warn" | "" } {
  switch ((s || "").toUpperCase()) {
    case "READY": return { label: "Thành công", cls: "ok" };
    case "ERROR": return { label: "Lỗi", cls: "bad" };
    case "CANCELED": return { label: "Đã huỷ", cls: "" };
    case "BUILDING": case "INITIALIZING": case "QUEUED": return { label: "Đang build", cls: "warn" };
    default: return { label: s || "—", cls: "" };
  }
}
export function runState(status: string, conclusion: string | null): { label: string; cls: "ok" | "bad" | "warn" | "" } {
  if (status !== "completed") return { label: status === "queued" ? "Đang chờ" : "Đang chạy", cls: "warn" };
  if (conclusion === "success") return { label: "Thành công", cls: "ok" };
  if (conclusion === "failure" || conclusion === "timed_out") return { label: "Lỗi", cls: "bad" };
  return { label: conclusion ?? "—", cls: "" };
}
/** t: lấy từ useT() để hiện theo ngôn ngữ người dùng. */
export const ago = (d: string | number | null, t: T = vi) => {
  if (!d) return "—";
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return t("vừa xong");
  if (s < 3600) return t("{n} phút trước", { n: Math.floor(s / 60) });
  if (s < 86400) return t("{n} giờ trước", { n: Math.floor(s / 3600) });
  return t("{n} ngày trước", { n: Math.floor(s / 86400) });
};
