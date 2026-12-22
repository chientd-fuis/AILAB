import { pageAuth } from "@/lib/auth/session";
import TemplatesManager from "@/components/creator/TemplatesManager";

export default async function TemplatesPage() {
  await pageAuth({ owner: true });
  return <TemplatesManager />;
}
