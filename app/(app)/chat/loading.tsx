import Skeleton from "@/components/Skeleton";
import { getT } from "@/lib/i18n/server";

export default async function Loading() {
  const { t } = await getT();
  return <Skeleton kind="chat" eyebrow="Chat AI" title={t("Chat với Claude")} />;
}
