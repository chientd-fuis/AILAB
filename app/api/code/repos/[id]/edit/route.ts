import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/ratelimit";
import { aiEditFile } from "@/lib/code/ai";
import { cleanPath, getRepoRow } from "@/lib/code/repo";
import { DEFAULT_MODEL, isModel } from "@/lib/defaults";
import { readFile } from "@/lib/github";
import { body, route, str } from "@/lib/http";

// Claude viết lại cả file có thể mất vài phút.
export const maxDuration = 300;

/** Nhờ Claude sửa 1 file. Tạo bản nháp (chưa commit) để xem diff. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  await rateLimit(`code-edit:${user.id}`, 40, 3600);
  const r = await getRepoRow((await params).id);
  const b = await body(req);
  const path = cleanPath(b.path);
  const instruction = str(b.instruction, "yêu cầu sửa", 4000);
  const model = isModel(b.model) ? b.model : DEFAULT_MODEL;
  // Luôn đọc bản mới nhất trên GitHub, không tin nội dung trình duyệt gửi lên.
  const f = await readFile(r.fullName, path, r.defaultBranch);
  const out = await aiEditFile({
    userId: user.id, repo: r.fullName, path, original: f?.content ?? null, instruction,
    selection: typeof b.selection === "string" ? b.selection : undefined, model,
  });
  const [edit] = await db
    .insert(schema.codeEdits)
    .values({
      repoId: r.id, path, branch: r.defaultBranch, baseSha: f?.sha ?? null, original: f?.content ?? null,
      proposed: out.content, instruction, summary: out.summary, model, costUsd: out.costUsd, createdBy: user.id,
    })
    .returning();
  await audit(user.id, "code.ai_edit", { repo: r.fullName, path, costUsd: out.costUsd });
  return { edit, unchanged: f?.content === out.content };
});
