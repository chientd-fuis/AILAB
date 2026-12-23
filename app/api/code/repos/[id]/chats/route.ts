import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { getRepoRow } from "@/lib/code/repo";
import { DEFAULT_MODEL, isModel } from "@/lib/defaults";
import { body, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const r = await getRepoRow((await params).id);
  const C = schema.codeChats;
  return { chats: await db.select().from(C).where(and(eq(C.repoId, r.id), eq(C.userId, user.id))).orderBy(desc(C.updatedAt)).limit(50) };
});

export const POST = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const r = await getRepoRow((await params).id);
  const b = await body(req);
  const [chat] = await db.insert(schema.codeChats).values({ repoId: r.id, userId: user.id, model: isModel(b.model) ? b.model : DEFAULT_MODEL }).returning();
  return { chat };
});
