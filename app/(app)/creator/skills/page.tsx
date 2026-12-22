import { pageAuth } from "@/lib/auth/session";
import SkillsManager from "@/components/creator/SkillsManager";

export default async function SkillsPage() {
  await pageAuth({ owner: true });
  return <SkillsManager />;
}
