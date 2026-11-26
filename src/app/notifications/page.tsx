import { NotificationsBoard } from "@/components/notifications-board";
import { listNotifications } from "@/lib/services/notifications";

export const dynamic = "force-dynamic";

export default function NotificationsPage() {
  const data = listNotifications(0);
  return <NotificationsBoard initialItems={data.items} />;
}
