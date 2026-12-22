import { requireAuth } from "@/lib/auth/session";
import { route } from "@/lib/http";
import { notify } from "@/lib/telegram";

export const POST = route(async () => {
  await requireAuth({ owner: true });
  const [group, owner] = await Promise.all([
    notify("group", "✅ AILAB đã kết nối nhóm Telegram."),
    notify("owner", "✅ AILAB đã kết nối chat riêng của chủ workspace."),
  ]);
  return { group, owner };
});
