import { OverviewBoard } from "@/components/overview-board";
import { listOverviewProjects } from "@/lib/services/dashboard";

export const dynamic = "force-dynamic";

export default function OverviewPage() {
  const data = listOverviewProjects({ includeAll: true });
  return <OverviewBoard items={data.items} groups={data.groups} />;
}
