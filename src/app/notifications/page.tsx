import { NotificationsBoard } from "@/components/notifications-board";
import { listOverviewProjects } from "@/lib/services/dashboard";
import { listNotifications } from "@/lib/services/notifications";

export const dynamic = "force-dynamic";

export default function NotificationsPage() {
  const data = listNotifications(0);
  const overview = listOverviewProjects({ includeAll: true });
  return (
    <NotificationsBoard
      initialItems={data.items}
      projects={overview.items.map((p) => ({
        projectId: p.projectId,
        name: p.name,
        pathWithNamespace: p.pathWithNamespace,
      }))}
    />
  );
}
