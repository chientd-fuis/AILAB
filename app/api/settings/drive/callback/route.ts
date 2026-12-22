import { NextResponse } from "next/server";
import { audit } from "@/lib/audit";
import { getAuth } from "@/lib/auth/session";
import { takeChallenge } from "@/lib/auth/challenge";
import { completeOAuth } from "@/lib/drive";
import { appUrl } from "@/lib/http";

export async function GET(req: Request) {
  const back = (q: string) => NextResponse.redirect(`${appUrl()}/settings?tab=connect&drive=${q}`);
  const url = new URL(req.url);
  const a = await getAuth();
  if (!a || !a.session.mfa || a.user.role !== "owner") return NextResponse.redirect(`${appUrl()}/login`);
  if (url.searchParams.get("error")) return back("denied");
  try {
    const ch = await takeChallenge(url.searchParams.get("state"), "drive-oauth");
    if (ch.userId !== a.user.id) return back("error");
    const { email } = await completeOAuth(url.searchParams.get("code") || "");
    await audit(a.user.id, "drive.connected", { email });
    return back("ok");
  } catch (e) {
    console.error(e);
    return back("error");
  }
}
