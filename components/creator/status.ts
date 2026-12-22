export const STATUS: Record<string, { label: string; color: string }> = {
  pending: { label: "Chờ xử lý", color: "#B4C6E4" },
  drafting: { label: "Đang soạn", color: "#7DF0FF" },
  in_review: { label: "Chờ duyệt", color: "#22E3FF" },
  changes_requested: { label: "Cần sửa", color: "#FBBF24" },
  approved: { label: "Đã duyệt", color: "#34D399" },
  scheduled: { label: "Đã lên lịch", color: "#A78BFA" },
  published: { label: "Đã đăng", color: "#9DB3D6" },
};

export const PLATFORM_COLOR: Record<string, string> = {
  TikTok: "#F472B6",
  Facebook: "#60A5FA",
  Instagram: "#C084FC",
  YouTube: "#F87171",
};

export const SOURCE_LABEL: Record<string, string> = { ai: "Claude viết", manual: "Sửa tay", ai_edit: "Sửa bằng AI" };
