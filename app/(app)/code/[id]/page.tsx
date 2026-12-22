import { pageAuth } from "@/lib/auth/session";
import RepoPage from "@/components/code/RepoPage";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await pageAuth({ owner: true });
  return <RepoPage id={(await params).id} />;
}
