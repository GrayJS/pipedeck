import { getCurrentOperator } from "@/lib/auth/oauth";
import { OperationsBoard } from "@/components/operations-board";
import { listUserActionAudit } from "@/lib/services/actions";
import { listOverviewProjects } from "@/lib/services/dashboard";

export const dynamic = "force-dynamic";

export default async function OperationsPage() {
  const operator = await getCurrentOperator();
  const initialAudit = listUserActionAudit(operator.userId ?? undefined);
  const overview = listOverviewProjects({ includeAll: true });
  return <OperationsBoard projects={overview.items} initialAudit={initialAudit} />;
}
