import "server-only";

type Target = "group" | "owner";

/** Gửi tin Telegram. Không ném lỗi: thông báo hỏng không được làm hỏng thao tác chính. */
export async function notify(target: Target, text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = target === "group" ? process.env.TELEGRAM_GROUP_CHAT_ID : process.env.TELEGRAM_OWNER_CHAT_ID;
  if (!token || !chatId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
    });
    return res.ok;
  } catch (e) {
    console.error("telegram failed", e);
    return false;
  }
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
