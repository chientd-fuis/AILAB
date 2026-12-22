import { NextResponse } from "next/server";
import { db, schema } from "@/lib/db";
import { getAuth } from "@/lib/auth/session";
import { randomToken } from "@/lib/crypto";
import { authUrl } from "@/lib/drive";
import { appUrl } from "@/lib/http";

// Bấm "Kết nối Google Drive" → chuyển sang trang đồng ý của Google.
export async function GET() {
  const a = await getAuth();
  if (!a || !a.session.mfa || a.user.role !== "owner") return NextResponse.redirect(`${appUrl()}/login`);
  // Kết nối Drive là thao tác nhạy cảm: cần 2FA trong 10 phút gần nhất
  if (a.user.totpEnabled && Date.now() - (a.session.stepUpAt?.getTime() ?? 0) > 10 * 60 * 1000) {
    return NextResponse.redirect(`${appUrl()}/settings?tab=connect&drive=stepup`);
  }
  const state = randomToken(24);
  await db.insert(schema.authChallenges).values({
    id: state,
    challenge: state,
    purpose: "drive-oauth",
    userId: a.user.id,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  try {
    return NextResponse.redirect(authUrl(state));
  } catch {
    return NextResponse.redirect(`${appUrl()}/settings?tab=connect&drive=missing`);
  }
}
