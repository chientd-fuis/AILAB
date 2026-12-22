import { pageAuth } from "@/lib/auth/session";
import PasteMode from "@/components/code/PasteMode";

export default async function Page() {
  await pageAuth({ owner: true });
  return <PasteMode />;
}
