import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { body, HttpError, rawStr, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

async function getEdit(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Không tìm thấy bản nháp");
  const [e] = await db.select().from(schema.codeEdits).where(eq(schema.codeEdits.id, id));
  if (!e) throw new HttpError(404, "Không tìm thấy bản nháp");
  return e;
}

export const GET = route<Ctx>(async (_req, { params }) => {
  await requireAuth({ owner: true });
  return { edit: await getEdit((await params).id) };
});

/** Sửa tay bản đề xuất trước khi commit. */
export const PATCH = route<Ctx>(async (req, { params }) => {
  await requireAuth({ owner: true });
  const e = await getEdit((await params).id);
  if (e.status !== "draft") throw new HttpError(409, "Bản nháp này đã commit hoặc đã bỏ");
  const b = await body(req);
  const proposed = rawStr(b.proposed, "nội dung", 400_000);
  const [u] = await db.update(schema.codeEdits).set({ proposed }).where(eq(schema.codeEdits.id, e.id)).returning();
  return { edit: u };
});

/** Bỏ bản nháp. */
export const DELETE = route<Ctx>(async (_req, { params }) => {
  await requireAuth({ owner: true });
  const e = await getEdit((await params).id);
  if (e.status === "draft") await db.update(schema.codeEdits).set({ status: "discarded" }).where(eq(schema.codeEdits.id, e.id));
  return { ok: true };
});
