import ChatView from "@/components/chat/ChatView";
import { pageAuth } from "@/lib/auth/session";

export default async function Page() {
  await pageAuth({ owner: true });
  return <ChatView />;
}
