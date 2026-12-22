// Skill và mẫu mặc định, nạp bởi scripts/migrate.ts (chỉ thêm nếu chưa có).
import type { TemplateField } from "../db/schema";

export const SEED_SKILLS = [
  {
    slug: "brand-voice",
    name: "Giọng thương hiệu",
    area: "shared" as const,
    description: "Áp dụng cho mọi nội dung: cách viết, cách nói, xưng hô, từ nên dùng và từ cấm.",
    instructions: `# Giọng thương hiệu

(Chủ workspace sửa phần này cho đúng thương hiệu của bạn.)

## Cách viết và cách nói
- Xưng "mình", gọi khán giả là "bạn".
- Câu ngắn, rõ ý, gần gũi như nói chuyện với bạn bè.
- Không dùng tiếng lóng khó hiểu, không viết hoa cả câu.

## Từ nên dùng
- (điền các từ, câu cửa miệng quen thuộc của thương hiệu)

## Từ cấm
- "siêu phẩm", "đỉnh của chóp", "rẻ nhất thị trường"`,
  },
  {
    slug: "video-script",
    name: "Kịch bản video ngắn",
    area: "creator" as const,
    description: "Viết kịch bản TikTok, Reels, Shorts có lời đọc để nói thành tiếng.",
    instructions: `# Kịch bản video ngắn

Viết kịch bản cho video dọc ngắn. Trả về đúng định dạng Markdown sau, không thêm lời dẫn:

## Hook
Một câu mở đầu cho 3 giây đầu, gây tò mò.

## Kịch bản
| Thời gian | Hình ảnh | Lời đọc |
| --- | --- | --- |
| 0–3s | mô tả cảnh quay | lời đọc |

## Caption
Caption ngắn kèm lời kêu gọi hành động.

## Hashtag
5–8 hashtag liên quan.

## Quy tắc lời đọc
- Viết để NÓI thành tiếng: mỗi câu tối đa khoảng 15 chữ.
- Dùng " / " để đánh dấu chỗ ngắt hơi, **in đậm** từ cần nhấn giọng.
- Tổng thời lượng các cảnh khớp với thời lượng yêu cầu; tốc độ đọc khoảng 3 chữ mỗi giây.
- Cảnh cuối có lời kêu gọi hành động.`,
  },
  {
    slug: "social-post",
    name: "Bài social theo nền tảng",
    area: "creator" as const,
    description: "Viết bài Facebook, caption Instagram, caption TikTok theo mục tiêu và độ dài.",
    instructions: `# Bài social theo nền tảng

Trả về đúng định dạng Markdown sau, không thêm lời dẫn:

## Tiêu đề
Một dòng mở đầu thu hút.

## Nội dung
Thân bài theo độ dài yêu cầu. Facebook: xuống dòng sau mỗi ý. Instagram: đoạn ngắn, có emoji vừa phải.

## Lời kêu gọi
Một câu kêu gọi hành động rõ ràng.

## Hashtag
3–8 hashtag liên quan.`,
  },
  {
    slug: "code-edit",
    name: "Sửa code",
    area: "code" as const,
    description: "Dùng khi Claude sửa một file trong repo hoặc đoạn code dán vào.",
    instructions: `# Sửa code

## Nguyên tắc
- Chỉ sửa đúng phần được yêu cầu. Giữ nguyên mọi phần khác, kể cả khoảng trắng, thứ tự import và comment.
- Giữ phong cách sẵn có của file: thụt lề, dấu nháy, dấu chấm phẩy, cách đặt tên.
- Không thêm thư viện mới nếu không được yêu cầu.
- Không xoá code mà bạn không chắc là thừa.
- Nếu yêu cầu không rõ hoặc có rủi ro, vẫn làm phương án an toàn nhất và nói rõ trong phần tóm tắt.
- Comment mới viết bằng ngôn ngữ đang dùng trong file.`,
  },
];

const videoFields: TemplateField[] = [
  { key: "topic", label: "Chủ đề", type: "text", required: true, placeholder: "Ví dụ: Bộ sưu tập áo dài Tết 2027" },
  { key: "audience", label: "Đối tượng xem", type: "text", placeholder: "Ví dụ: Nữ 22–35, thích phong cách hiện đại" },
  { key: "duration", label: "Thời lượng", type: "select", options: ["15 giây", "30 giây", "60 giây", "3 phút"], required: true },
  { key: "tone", label: "Giọng điệu", type: "select", options: ["Trẻ trung", "Chuyên gia", "Hài hước", "Cảm xúc"] },
  { key: "cta", label: "Kêu gọi hành động", type: "text", placeholder: "Ví dụ: Đặt trước giảm 10%" },
];

const socialFields: TemplateField[] = [
  { key: "topic", label: "Chủ đề", type: "text", required: true },
  { key: "goal", label: "Mục tiêu", type: "select", options: ["Bán hàng", "Tăng tương tác", "Chia sẻ kiến thức", "Thông báo"], required: true },
  { key: "length", label: "Độ dài", type: "select", options: ["Ngắn (dưới 80 chữ)", "Vừa (80–200 chữ)", "Dài (200–400 chữ)"] },
  { key: "tone", label: "Giọng điệu", type: "select", options: ["Thân thiện", "Chuyên nghiệp", "Hài hước"] },
  { key: "details", label: "Thông tin cần có", type: "textarea", placeholder: "Giá, thời gian, địa chỉ, ưu đãi…" },
];

export const SEED_TEMPLATES = [
  {
    name: "Kịch bản TikTok",
    kind: "video_script" as const,
    platform: "TikTok",
    description: "Kịch bản video dọc có hook, bảng cảnh, lời đọc, caption, hashtag.",
    fields: videoFields,
    skillSlug: "video-script",
    model: "claude-sonnet-5-5",
    prompt: `Viết kịch bản video {{platform}} về chủ đề: {{topic}}.
Đối tượng xem: {{audience}}.
Thời lượng: {{duration}}. Giọng điệu: {{tone}}.
Kêu gọi hành động: {{cta}}.`,
  },
  {
    name: "Bài Facebook",
    kind: "social_post" as const,
    platform: "Facebook",
    description: "Bài đăng Facebook Page theo mục tiêu và độ dài.",
    fields: socialFields,
    skillSlug: "social-post",
    model: "claude-sonnet-5-5",
    prompt: `Viết bài {{platform}} về chủ đề: {{topic}}.
Mục tiêu: {{goal}}. Độ dài: {{length}}. Giọng điệu: {{tone}}.
Thông tin cần có: {{details}}`,
  },
  {
    name: "Caption Instagram",
    kind: "social_post" as const,
    platform: "Instagram",
    description: "Caption ngắn cho bài ảnh Instagram.",
    fields: socialFields.filter((f) => f.key !== "length"),
    skillSlug: "social-post",
    model: "claude-haiku-5-5",
    prompt: `Viết caption {{platform}} ngắn (dưới 80 chữ) về chủ đề: {{topic}}.
Mục tiêu: {{goal}}. Giọng điệu: {{tone}}.
Thông tin cần có: {{details}}`,
  },
];
