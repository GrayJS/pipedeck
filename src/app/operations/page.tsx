import { OperationsBoard } from "@/components/operations-board";
import { listUserActionAudit } from "@/lib/services/actions";
import { listOverviewProjects } from "@/lib/services/dashboard";

export const dynamic = "force-dynamic";

export default function OperationsPage() {
  const initialAudit = listUserActionAudit(1);
  const overview = listOverviewProjects({ includeAll: true });
  return <OperationsBoard projects={overview.items} initialAudit={initialAudit} />;
}
