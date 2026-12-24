import { pageAuth } from "@/lib/auth/session";
import SettingsTabs from "@/components/settings/SettingsTabs";
import { getT } from "@/lib/i18n/server";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { user } = await pageAuth();
  const { tab } = await searchParams;
  const { t } = await getT();
  const env = user.role === "owner"
    ? {
        anthropic: !!process.env.ANTHROPIC_API_KEY,
        telegram: !!process.env.TELEGRAM_BOT_TOKEN,
        telegramGroup: !!process.env.TELEGRAM_GROUP_CHAT_ID,
        telegramOwner: !!process.env.TELEGRAM_OWNER_CHAT_ID,
        resend: !!process.env.RESEND_API_KEY,
        google: !!process.env.GOOGLE_CLIENT_ID,
        github: !!process.env.GITHUB_TOKEN,
        vercel: !!process.env.VERCEL_TOKEN,
        qstash: !!process.env.QSTASH_TOKEN,
        meta: !!process.env.META_APP_ID && !!process.env.META_APP_SECRET,
        tiktok: !!process.env.TIKTOK_CLIENT_KEY && !!process.env.TIKTOK_CLIENT_SECRET,
        cron: !!process.env.CRON_SECRET,
        ownerPasswordLeft: !!process.env.OWNER_PASSWORD,
      }
    : null;
  return (
    <>
      <header className="stack" style={{ gap: 6 }}>
        <span className="eyebrow">{user.role === "owner" ? t("Cài đặt chung") : t("Tài khoản")}</span>
        <h1>{user.role === "owner" ? t("Cài đặt chung") : t("Tài khoản của bạn")}</h1>
      </header>
      <SettingsTabs owner={user.role === "owner"} initial={tab} env={env} />
    </>
  );
}
