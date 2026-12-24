import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth, requireStepUp } from "@/lib/auth/session";
import { MODELS } from "@/lib/defaults";
import { body, HttpError, route } from "@/lib/http";

export const GET = route(async () => {
  await requireAuth({ owner: true });
  return { prices: await db.select().from(schema.modelPrices) };
});

export const PUT = route(async (req) => {
  const { user } = await requireStepUp({ owner: true });
  const b = await body<{ prices?: { model: string; inputPerMTok: number; outputPerMTok: number }[] }>(req);
  if (!Array.isArray(b.prices)) throw new HttpError(400, "Thiếu prices");
  for (const p of b.prices) {
    if (!MODELS.some((m) => m.id === p.model)) continue;
    const i = Number(p.inputPerMTok);
    const o = Number(p.outputPerMTok);
    if (!(i >= 0 && o >= 0 && i < 1000 && o < 1000)) throw new HttpError(400, "Giá không hợp lệ cho {model}", undefined, { model: p.model });
    const row = { model: p.model, inputPerMTok: i, outputPerMTok: o, verified: true, updatedAt: new Date() };
    await db.insert(schema.modelPrices).values(row).onConflictDoUpdate({ target: schema.modelPrices.model, set: row });
  }
  await audit(user.id, "settings.prices_updated");
  return { prices: await db.select().from(schema.modelPrices) };
});
