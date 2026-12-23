import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/ratelimit";
import { chatMessages, getChat, runStep } from "@/lib/code/chat";
import { cleanPath, getRepoRow } from "@/lib/code/repo";
import { body, route, str } from "@/lib/http";

export const maxDuration = 300;

/**
 * Có `content`: gửi tin nhắn mới rồi chạy bước đầu. Không có: chạy bước tiếp theo (hoặc thử lại bước lỗi).
 * Trả `done: false` thì trình duyệt gọi tiếp.
 */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  await rateLimit(`code-chat:${user.id}`, 200, 3600);
  const chat = await getChat((await params).id, user.id);
  const repo = await getRepoRow(chat.repoId);
  const b = await body(req);
  if (b.content !== undefined) {
    const content = str(b.content, "tin nhắn", 20_000);
    // @đường/dẫn trong tin nhắn: nạp sẵn file đó, đỡ một lượt hỏi.
    const reads = [...content.matchAll(/(?:^|\s)@([^\s@]+)/g)].flatMap((m) => { try { return [cleanPath(m[1].replace(/[.,;:!?)]+$/, ""))]; } catch { return []; } });
    const first = !(await chatMessages(chat.id)).length;
    await db.insert(schema.codeChatMessages).values({ chatId: chat.id, role: "user", content, reads: [...new Set(reads)].slice(0, 10) });
    if (first) await db.update(schema.codeChats).set({ title: content.split("\n")[0].slice(0, 60) }).where(eq(schema.codeChats.id, chat.id));
  }
  const m = await runStep({ userId: user.id, repo, chat });
  if (m.editIds.length) await audit(user.id, "code.ai_edit", { repo: repo.fullName, files: m.editIds.length, chat: chat.id });
  return { done: m.done, reads: m.reads, edits: m.editIds.length };
});
