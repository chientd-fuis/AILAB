"use client";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export async function api<T = any>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { "Content-Type": "application/json", ...(rest.headers ?? {}) } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && data.code === "unauthenticated" && typeof window !== "undefined") window.location.href = "/login";
    throw new ApiError(res.status, data.error || `Lỗi ${res.status}`, data.code);
  }
  return data as T;
}

/** Như api(), nhưng nếu server đòi nhập lại mã 2FA thì mở hộp thoại rồi thử lại một lần. */
export async function apiStep<T = any>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  try {
    return await api<T>(url, init);
  } catch (e) {
    if (e instanceof ApiError && e.code === "step_up") {
      const ok = await requestStepUp();
      if (ok) return api<T>(url, init);
      throw new ApiError(403, "Đã huỷ xác thực");
    }
    throw e;
  }
}

export function requestStepUp(): Promise<boolean> {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent("ailab:stepup", { detail: { resolve } }));
  });
}

/** Báo cho thanh trạng thái biết vừa có lượt gọi AI hoặc commit, để làm mới số liệu. */
export const notifyUsage = () => window.dispatchEvent(new Event("ailab:usage"));
/** Mở bong bóng chat (máy tính). */
export const openChatPanel = () => window.dispatchEvent(new Event("ailab:chat"));
export const isPhone = () => window.matchMedia("(max-width: 860px)").matches;

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const fmtUsd = (n: number) => `$${(n ?? 0).toFixed(n < 1 ? 3 : 2)}`;
export const fmtTime = (d: string | Date | null) =>
  d ? new Date(d).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "—";
