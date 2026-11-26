import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";

export interface NotificationItem {
  id: number;
  projectId: number;
  projectName: string;
  pipelineId: number;
  ref: string;
  status: string;
  observedAt: string;
}

export function listNotifications(afterId = 0): {
  items: NotificationItem[];
  nextAfterId: number;
  earliestAvailableId: number;
  cursorExpired: boolean;
} {
  const config = getConfig();
  if (config.DEMO_MODE) {
    const demo: NotificationItem[] = [
      {
        id: 103,
        projectId: 101,
        projectName: "api-gateway",
        pipelineId: 4821,
        ref: "main",
        status: "manual",
        observedAt: "2026-11-26T14:26:00.000Z",
      },
      {
        id: 102,
        projectId: 103,
        projectName: "worker",
        pipelineId: 4811,
        ref: "develop",
        status: "failed",
        observedAt: "2026-11-26T13:52:00.000Z",
      },
      {
        id: 101,
        projectId: 101,
        projectName: "api-gateway",
        pipelineId: 4798,
        ref: "main",
        status: "failed",
        observedAt: "2026-11-25T16:20:00.000Z",
      },
    ];
    const items = demo.filter((n) => n.id > afterId);
    return {
      items,
      nextAfterId: demo[0]?.id ?? afterId,
      earliestAvailableId: 101,
      cursorExpired: afterId > 0 && afterId < 100,
    };
  }

  const db = getDb();
  const instanceId = new URL(config.GITLAB_BASE_URL).origin;
  const bounds = db
    .prepare("SELECT MIN(id) AS min_id, MAX(id) AS max_id FROM notification_events")
    .get() as { min_id: number | null; max_id: number | null };

  const earliestAvailableId = bounds.min_id ?? 0;
  const cursorExpired = afterId > 0 && earliestAvailableId > 0 && afterId < earliestAvailableId - 1;

  const rows = db
    .prepare(
      `SELECT n.id, n.project_id, p.name AS project_name, n.pipeline_id,
              COALESCE(pl.ref, 'main') AS ref, n.status, n.observed_at
       FROM notification_events n
       INNER JOIN projects p
         ON p.instance_id = ? AND p.project_id = n.project_id AND p.access_status = 'active'
       LEFT JOIN pipelines pl
         ON pl.instance_id = p.instance_id AND pl.project_id = n.project_id AND pl.pipeline_id = n.pipeline_id
       WHERE n.id > ?
       ORDER BY n.id DESC
       LIMIT 50`,
    )
    .all(instanceId, afterId) as Array<{
    id: number;
    project_id: number;
    project_name: string;
    pipeline_id: number;
    ref: string;
    status: string;
    observed_at: string;
  }>;

  return {
    items: rows.map((r) => ({
      id: r.id,
      projectId: r.project_id,
      projectName: r.project_name,
      pipelineId: r.pipeline_id,
      ref: r.ref,
      status: r.status,
      observedAt: r.observed_at,
    })),
    nextAfterId: bounds.max_id ?? afterId,
    earliestAvailableId,
    cursorExpired,
  };
}
