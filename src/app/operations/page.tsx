import { OperationsBoard } from "@/components/operations-board";
import { listUserActionAudit } from "@/lib/services/actions";

export const dynamic = "force-dynamic";

export default function OperationsPage() {
  const initialAudit = listUserActionAudit(1);
  return <OperationsBoard initialAudit={initialAudit} />;
}
