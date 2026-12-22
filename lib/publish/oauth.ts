import "server-only";
import { NextResponse } from "next/server";
import { db, schema } from "../db";
import { audit } from "../audit";
import { getAuth } from "../auth/session";
import { takeChallenge } from "../auth/challenge";
import { encrypt, randomToken } from "../crypto";
import { appUrl } from "../http";
import { fbAuthUrl, fbCompleteOAuth, fbConfigured } from "./facebook";
import { ttAuthUrl, ttCompleteOAuth, ttConfigured } from "./tiktok";

type Plat = "facebook" | "tiktok";
const back = (p: Plat, q: string) => NextResponse.redirect(`${appUrl()}/settings?tab=connect&${p === "facebook" ? "fb" : "tt"}=${q}`);

/** Bấm "Kết nối" → (cần 2FA trong 10 phút) → sang trang đồng ý của Facebook/TikTok. */
export async function startOAuth(p: Plat) {
  const a = await getAuth();
  if (!a || !a.session.mfa || a.user.role !== "owner") return NextResponse.redirect(`${appUrl()}/login`);
  if (a.user.totpEnabled && Date.now() - (a.session.stepUpAt?.getTime() ?? 0) > 10 * 60 * 1000) return back(p, "stepup");
  if (!(p === "facebook" ? fbConfigured() : ttConfigured())) return back(p, "missing");
  const state = randomToken(24);
  await db.insert(schema.authChallenges).values({ id: state, challenge: state, purpose: `${p}-oauth`, userId: a.user.id, expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
  return NextResponse.redirect(p === "facebook" ? fbAuthUrl(state) : ttAuthUrl(state));
}

/** Nhận code, lưu token (mã hoá). Facebook: mỗi Fanpage một tài khoản. */
export async function finishOAuth(p: Plat, req: Request) {
  const url = new URL(req.url);
  const a = await getAuth();
  if (!a || !a.session.mfa || a.user.role !== "owner") return NextResponse.redirect(`${appUrl()}/login`);
  if (url.searchParams.get("error")) return back(p, "denied");
  try {
    const ch = await takeChallenge(url.searchParams.get("state"), `${p}-oauth`);
    if (ch.userId !== a.user.id) return back(p, "error");
    const code = url.searchParams.get("code") || "";
    const A = schema.platformAccounts;
    if (p === "facebook") {
      const pages = await fbCompleteOAuth(code);
      if (!pages.length) return back(p, "nopage");
      for (const pg of pages) {
        await db
          .insert(A)
          .values({ platform: "facebook", externalId: pg.id, name: pg.name, avatarUrl: pg.picture, tokenEnc: encrypt(pg.token), connectedBy: a.user.id })
          .onConflictDoUpdate({
            target: [A.platform, A.externalId],
            set: { name: pg.name, avatarUrl: pg.picture, tokenEnc: encrypt(pg.token), status: "ok", lastError: null, updatedAt: new Date() },
          });
      }
      await audit(a.user.id, "platform.connected", { platform: "facebook", pages: pages.map((x) => x.name) });
      return back(p, `ok&n=${pages.length}`);
    }
    const t = await ttCompleteOAuth(code);
    const vals = {
      name: t.name, avatarUrl: t.avatar, tokenEnc: encrypt(t.accessToken), refreshEnc: encrypt(t.refreshToken),
      expiresAt: t.expiresAt, refreshExpiresAt: t.refreshExpiresAt, status: "ok" as const, lastError: null, updatedAt: new Date(),
    };
    await db.insert(A).values({ platform: "tiktok", externalId: t.openId, connectedBy: a.user.id, ...vals }).onConflictDoUpdate({ target: [A.platform, A.externalId], set: vals });
    await audit(a.user.id, "platform.connected", { platform: "tiktok", name: t.name });
    return back(p, "ok");
  } catch (e) {
    console.error(e);
    return back(p, "error");
  }
}
