import { eq, max } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { getContent, LOCKED } from "@/lib/creator/access";
import { buildSystem, buildUserMessage, fillPrompt, getSkill } from "@/lib/creator/ai";
import { getBusiness } from "@/lib/creator/business";
import { completeClaude } from "@/lib/ai/claude";
import { isModel } from "@/lib/defaults";
import { body, HttpError, route } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 300;

// Chủ workspace chạy Claude trên input của thành viên, tạo 1–3 phiên bản.
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const c = await getContent((await params).id);
  if (LOCKED.includes(c.status)) throw new HttpError(400, "Bài đã duyệt, không tạo lại được");
  const b = await body<{ variants?: number; model?: string }>(req);
  const n = Math.max(1, Math.min(3, Math.round(Number(b.variants ?? 3))));
  const [tpl] = c.templateId ? await db.select().from(schema.creatorTemplates).where(eq(schema.creatorTemplates.id, c.templateId)) : [];
  if (!tpl) throw new HttpError(400, "Bài không còn mẫu để tạo");
  const model = isModel(b.model) ? b.model : tpl.model;
  const skill = await getSkill(tpl.skillId, tpl.skillVersion);
  const system = await buildSystem(skill, undefined, await getBusiness(c.businessId));
  const files = await db.select().from(schema.assets).where(eq(schema.assets.contentId, c.id));
  const prompt = fillPrompt(tpl.prompt, c.inputs, tpl.platform);

  const results = await Promise.all(
    Array.from({ length: n }, async (_, i) => {
      const msg = await buildUserMessage({ prompt, brief: c.brief, assets: files, variant: i + 1, total: n });
      return completeClaude({ userId: user.id, area: "creator", feature: "generate", model, system, messages: [msg], maxTokens: 3000 });
    })
  );

  const [{ r }] = await db.select({ r: max(schema.contentVersions.round) }).from(schema.contentVersions).where(eq(schema.contentVersions.contentId, c.id));
  const round = (r ?? 0) + 1;
  const versions = await db
    .insert(schema.contentVersions)
    .values(
      results.map((x, i) => ({
        contentId: c.id, round, variant: i + 1, body: x.text.trim(), source: "ai" as const, model,
        skillId: skill?.id ?? null, skillVersion: skill?.version ?? null, costUsd: x.costUsd, createdBy: user.id,
      }))
    )
    .returning();
  await db
    .update(schema.contents)
    .set({ status: c.status === "pending" || c.status === "changes_requested" || c.status === "drafting" ? "drafting" : c.status, currentVersionId: versions[0].id, updatedAt: new Date() })
    .where(eq(schema.contents.id, c.id));
  await audit(user.id, "creator.generated", { contentId: c.id, variants: n, model });
  return { versions, costUsd: results.reduce((s, x) => s + x.costUsd, 0) };
});
