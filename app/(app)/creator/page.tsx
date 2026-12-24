import { pageAuth } from "@/lib/auth/session";
import Library from "@/components/creator/Library";
import { listBusinesses, publicBusiness } from "@/lib/creator/business";

export default async function CreatorPage() {
  const { user } = await pageAuth();
  const businesses = (await listBusinesses()).map(publicBusiness);
  return <Library owner={user.role === "owner"} businesses={businesses} />;
}
