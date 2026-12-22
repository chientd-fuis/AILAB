import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { route } from "@/lib/http";
import { fbConfigured } from "@/lib/publish/facebook";
import { publishMock } from "@/lib/publish/mock";
import { qstashConfigured } from "@/lib/publish/qstash";
import { ttConfigured } from "@/lib/publish/tiktok";

/** Tài khoản nền tảng (không trả token). Thành viên chỉ thấy tài khoản đang bật. */
export const GET = route(async () => {
  const { user } = await requireAuth();
  const A = schema.platformAccounts;
  const rows = await db
    .select({ id: A.id, platform: A.platform, name: A.name, avatarUrl: A.avatarUrl, active: A.active, status: A.status, lastError: A.lastError, createdAt: A.createdAt })
    .from(A)
    .orderBy(asc(A.platform), asc(A.name));
  const owner = user.role === "owner";
  return {
    accounts: owner ? rows : rows.filter((r) => r.active).map(({ lastError, ...r }) => r),
    config: owner ? { facebook: fbConfigured(), tiktok: ttConfigured(), qstash: qstashConfigured(), cron: !!process.env.CRON_SECRET, mock: publishMock() } : null,
  };
});
