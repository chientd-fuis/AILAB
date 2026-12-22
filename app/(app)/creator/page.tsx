import { pageAuth } from "@/lib/auth/session";
import Library from "@/components/creator/Library";

export default async function CreatorPage() {
  const { user } = await pageAuth();
  return <Library owner={user.role === "owner"} />;
}
