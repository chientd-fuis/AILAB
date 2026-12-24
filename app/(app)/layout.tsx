import ChatBubble from "@/components/chat/ChatBubble";
import Nav from "@/components/Nav";
import StatusBar from "@/components/StatusBar";
import StepUpModal from "@/components/StepUpModal";
import { pageAuth } from "@/lib/auth/session";
import { cachedLimits, cachedSpending } from "@/lib/ai/budget";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = await pageAuth();
  let spend = null;
  if (user.role === "owner") {
    const [s, l] = await Promise.all([cachedSpending(), cachedLimits()]);
    spend = { month: s.month, limit: l.monthlyUsd };
  }
  return (
    <div className={`app ${user.role === "owner" ? "has-status" : ""}`}>
      <Nav user={{ name: user.name, role: user.role }} spend={spend} />
      <main className="content">{children}</main>
      {user.role === "owner" && <><ChatBubble /><StatusBar /></>}
      <StepUpModal />
    </div>
  );
}
