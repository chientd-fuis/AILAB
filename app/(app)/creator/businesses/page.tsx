import BusinessManager, { type FullBiz } from "@/components/creator/BusinessManager";
import { pageAuth } from "@/lib/auth/session";
import { listBusinesses } from "@/lib/creator/business";

export default async function BusinessesPage() {
  await pageAuth({ owner: true });
  const rows = await listBusinesses({ archived: true });
  return <BusinessManager initial={JSON.parse(JSON.stringify(rows)) as FullBiz[]} />;
}
