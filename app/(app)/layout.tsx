import Nav from "@/components/Nav";
import StepUpModal from "@/components/StepUpModal";
import { pageAuth } from "@/lib/auth/session";
import { getLimits, spending } from "@/lib/ai/budget";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = await pageAuth();
  let spend = null;
  if (user.role === "owner") {
    const [s, l] = await Promise.all([spending(), getLimits()]);
    spend = { month: s.month, limit: l.monthlyUsd };
  }
  return (
    <div className="app">
      <Nav user={{ name: user.name, role: user.role }} spend={spend} />
      <main className="content">{children}</main>
      <StepUpModal />
    </div>
  );
}
