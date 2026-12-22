import { pageAuth } from "@/lib/auth/session";
import CodeHome from "@/components/code/CodeHome";

export default async function CodePage() {
  await pageAuth({ owner: true });
  return <CodeHome />;
}
