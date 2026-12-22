/**
 * Lấy caption đăng bài từ bản đã duyệt (Markdown).
 * - Kịch bản video: dùng phần "Caption" + "Hashtag".
 * - Bài social: ghép Tiêu đề + Nội dung + Lời kêu gọi + Hashtag.
 * Bỏ ký hiệu Markdown để dán lên Facebook/TikTok không bị dấu * và #.
 */
export function sectionsOf(md: string): Record<string, string> {
  const out: Record<string, string> = {};
  let cur = "_";
  for (const line of md.replace(/\r/g, "").split("\n")) {
    const h = line.match(/^#{1,3}\s+(.+?)\s*$/);
    if (h) { cur = h[1].toLowerCase(); out[cur] = ""; continue; }
    out[cur] = (out[cur] ?? "") + line + "\n";
  }
  return out;
}

const plain = (s: string) =>
  s
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\s)\*(\S.*?)\*/g, "$1$2")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export function extractCaption(md: string): string {
  const s = sectionsOf(md);
  const pick = (...names: string[]) => names.map((n) => Object.keys(s).find((k) => k.startsWith(n))).filter(Boolean).map((k) => plain(s[k!])).filter(Boolean);
  if (Object.keys(s).some((k) => k.startsWith("caption"))) return pick("caption", "hashtag").join("\n\n");
  const social = pick("tiêu đề", "nội dung", "lời kêu gọi", "hashtag");
  if (social.length) return social.join("\n\n");
  // Không có cấu trúc: bỏ các dòng tiêu đề Markdown
  return plain(md.replace(/^#{1,6}\s+.*$/gm, ""));
}

export const CAPTION_MAX = { facebook: 60000, tiktok: 2200 } as const;
