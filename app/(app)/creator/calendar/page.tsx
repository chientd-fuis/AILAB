import { pageAuth } from "@/lib/auth/session";
import CalendarView from "@/components/creator/CalendarView";

export default async function Page() {
  await pageAuth();
  return <CalendarView />;
}
