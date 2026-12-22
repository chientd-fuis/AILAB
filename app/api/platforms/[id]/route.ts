import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth, requireStepUp } from "@/lib/auth/session";
import { body, HttpError, route } from "@/lib/http";
import { syncContentStatus } from "@/lib/publish/runner";

type Ctx = { params: Promise<{ id: string }> };
async function acc(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Không tìm thấy tài khoản");
  const [a] = await db.select().from(schema.platformAccounts).where(eq(schema.platformAccounts.id, id));
  if (!a) throw new HttpError(404, "Không tìm thấy tài khoản");
  return a;
}

/** Bật / tắt một Fanpage trong danh sách chọn khi đăng. */
export const PATCH = route<Ctx>(async (req, { params }) => {
  await requireAuth({ owner: true });
  const a = await acc((await params).id);
  const b = await body(req);
  await db.update(schema.platformAccounts).set({ active: b.active === true, updatedAt: new Date() }).where(eq(schema.platformAccounts.id, a.id));
  return { ok: true };
});

/** Gỡ tài khoản: xoá token, huỷ các bài chưa đăng của tài khoản này. */
export const DELETE = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireStepUp({ owner: true });
  const a = await acc((await params).id);
  const P = schema.publications;
  const canceled = await db
    .update(P)
    .set({ status: "canceled", error: "Đã gỡ tài khoản", updatedAt: new Date() })
    .where(and(eq(P.accountId, a.id), inArray(P.status, ["scheduled", "due", "failed"])))
    .returning({ contentId: P.contentId });
  await db.delete(schema.platformAccounts).where(eq(schema.platformAccounts.id, a.id));
  for (const c of new Set(canceled.map((x) => x.contentId))) await syncContentStatus(c);
  await audit(user.id, "platform.removed", { platform: a.platform, name: a.name, canceled: canceled.length });
  return { ok: true, canceled: canceled.length };
});
