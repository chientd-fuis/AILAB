// Dùng chung cho script migrate và app.

export const MODELS = [
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5 — cân bằng" },
  { id: "claude-opus-5-5", label: "Opus 5.5 — mạnh nhất" },
  { id: "claude-haiku-5-5", label: "Haiku 5.5 — rẻ, nhanh" },
] as const;
export type ModelId = (typeof MODELS)[number]["id"];
/** Tên hiển thị của chủ workspace (đổi bằng OWNER_NAME khi chạy db:migrate). */
export const DEFAULT_OWNER_NAME = "ChienTD";
export const DEFAULT_MODEL: ModelId = "claude-sonnet-5-5";
export const isModel = (v: unknown): v is ModelId => MODELS.some((m) => m.id === v);

/**
 * Giá USD cho 1 triệu token. ĐÂY LÀ GIÁ ƯỚC TÍNH (verified=false):
 * chủ workspace phải đối chiếu https://www.anthropic.com/pricing và sửa trong
 * Cài đặt chung → Chi phí. App hiện cảnh báo tới khi giá được xác nhận.
 */
export const DEFAULT_PRICES = [
  { model: "claude-opus-5-5", inputPerMTok: 5, outputPerMTok: 25, verified: false },
  { model: "claude-sonnet-5-5", inputPerMTok: 3, outputPerMTok: 15, verified: false },
  { model: "claude-haiku-5-5", inputPerMTok: 1, outputPerMTok: 5, verified: false },
];

export type Limits = {
  monthlyUsd: number | null;
  dailyUsd: number | null;
  warnPct: number; // cảnh báo khi đạt % này
  maxTokensPerCall: number;
  /** Riêng mảng Code: Claude phải viết lại cả file nên cần nhiều token hơn. */
  codeMaxTokens: number;
  allowedModels: string[];
  overrideUntil?: string | null; // chủ mở tạm khi đã bị chặn
};

export const DEFAULT_LIMITS: Limits = {
  monthlyUsd: 20,
  dailyUsd: 3,
  warnPct: 80,
  maxTokensPerCall: 8000,
  codeMaxTokens: 32000,
  allowedModels: MODELS.map((m) => m.id),
  overrideUntil: null,
};
