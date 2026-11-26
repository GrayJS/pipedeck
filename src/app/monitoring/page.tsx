import { getAdminContext } from "@/lib/auth/admin";
import { getMonitoringSettingsView } from "@/lib/services/monitoring";
import { MonitoringForbidden, MonitoringPanel } from "@/components/monitoring-panel";

export const dynamic = "force-dynamic";

export default async function MonitoringPage() {
  const admin = await getAdminContext();
  if (!admin.isAdmin) {
    return <MonitoringForbidden />;
  }

  const initialView = getMonitoringSettingsView();
  return <MonitoringPanel initialView={initialView} />;
}
