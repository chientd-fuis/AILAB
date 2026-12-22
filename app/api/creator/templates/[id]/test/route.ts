import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { buildSystem, buildUserMessage, fillPrompt, getSkill, validateInputs } from "@/lib/creator/ai";
import { completeClaude } from "@/lib/ai/claude";
import { body, HttpError, route } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 120;

// Chạy thử mẫu với input mẫu, không lưu bài.
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const [tpl] = await db.select().from(schema.creatorTemplates).where(eq(schema.creatorTemplates.id, (await params).id));
  if (!tpl) throw new HttpError(404, "Không tìm thấy mẫu");
  const b = await body<{ inputs?: unknown }>(req);
  const inputs = validateInputs(tpl.fields, b.inputs);
  const skill = await getSkill(tpl.skillId, tpl.skillVersion);
  const msg = await buildUserMessage({ prompt: fillPrompt(tpl.prompt, inputs, tpl.platform), assets: [] });
  const r = await completeClaude({ userId: user.id, area: "creator", feature: "template_test", model: tpl.model, system: await buildSystem(skill), messages: [msg], maxTokens: 3000 });
  return { text: r.text, costUsd: r.costUsd, skillVersion: skill?.version ?? null };
});
