import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";

export interface DailyMetricPoint {
  date: string;
  passed: number;
  failed: number;
  other: number;
}

export type MetricDaysWindow = 7 | 30 | 90;

export interface ProjectMetricsView {
  projectId: number;
  projectPath: string;
  days: MetricDaysWindow;
  ref: string;
  timeZone: string;
  totalRuns: number;
  successCount: number;
  failedCount: number;
  successRate: number | null;
  avgDurationSeconds: number | null;
  durationSampleCount: number;
  coveredDays: number;
  daily: DailyMetricPoint[];
  statusCounts: Record<string, number>;
  computedAt: string;
}

export function computeMetricsFromRows(params: {
  projectId: number;
  projectPath: string;
  days: MetricDaysWindow;
  ref: string;
  timeZone: string;
  rows: Array<{ status: string; duration_seconds: number | null; created_at: string }>;
}): ProjectMetricsView {
  const statusCounts: Record<string, number> = {};
  const dayMap = new Map<string, DailyMetricPoint>();

  let successCount = 0;
  let failedCount = 0;
  let durationSum = 0;
  let durationSampleCount = 0;

  for (const row of params.rows) {
    statusCounts[row.status] = (statusCounts[row.status] ?? 0) + 1;
    const dateKey = row.created_at.slice(5, 10);
    const point = dayMap.get(dateKey) ?? { date: dateKey, passed: 0, failed: 0, other: 0 };

    if (row.status === "success") {
      successCount += 1;
      point.passed += 1;
    } else if (row.status === "failed") {
      failedCount += 1;
      point.failed += 1;
    } else {
      point.other += 1;
    }

    if (
      (row.status === "success" || row.status === "failed") &&
      typeof row.duration_seconds === "number" &&
      row.duration_seconds > 0
    ) {
      durationSum += row.duration_seconds;
      durationSampleCount += 1;
    }

    dayMap.set(dateKey, point);
  }

  const decided = successCount + failedCount;
  const successRate = decided > 0 ? Math.round((successCount / decided) * 1000) / 10 : null;
  const avgDurationSeconds =
    durationSampleCount > 0 ? Math.round(durationSum / durationSampleCount) : null;

  return {
    projectId: params.projectId,
    projectPath: params.projectPath,
    days: params.days,
    ref: params.ref,
    timeZone: params.timeZone,
    totalRuns: params.rows.length,
    successCount,
    failedCount,
    successRate,
    avgDurationSeconds,
    durationSampleCount,
    coveredDays: params.days,
    daily: [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
    statusCounts,
    computedAt: new Date().toISOString(),
  };
}

export function getProjectMetrics(
  projectId: number,
  days: MetricDaysWindow = 7,
  ref = "all",
): ProjectMetricsView | null {
  const config = getConfig();
  if (config.DEMO_MODE) {
    return {
      projectId: 101,
      projectPath: "platform / api-gateway",
      days,
      ref,
      timeZone: config.DASHBOARD_TIME_ZONE,
      totalRuns: days === 7 ? 28 : 114,
      successCount: days === 7 ? 22 : 96,
      failedCount: days === 7 ? 2 : 9,
      successRate: days === 7 ? 91.7 : 91.4,
      avgDurationSeconds: days === 7 ? 222 : 215,
      durationSampleCount: days === 7 ? 24 : 105,
      coveredDays: days,
      daily: [
        { date: "11-20", passed: 2, failed: 0, other: 1 },
        { date: "11-21", passed: 4, failed: 1, other: 0 },
        { date: "11-22", passed: 2, failed: 0, other: 1 },
        { date: "11-23", passed: 4, failed: 0, other: 0 },
        { date: "11-24", passed: 3, failed: 0, other: 0 },
        { date: "11-25", passed: 3, failed: 1, other: 0 },
        { date: "11-26", passed: 4, failed: 0, other: 2 },
      ],
      statusCounts: {
        success: days === 7 ? 22 : 96,
        failed: days === 7 ? 2 : 9,
        canceled: days === 7 ? 2 : 5,
        skipped: days === 7 ? 1 : 2,
        manual: days === 7 ? 1 : 2,
      },
      computedAt: "2026-11-26T14:32:08.000Z",
    };
  }

  const db = getDb();
  const instanceId = new URL(config.GITLAB_BASE_URL).origin;
  const proj = db
    .prepare(
      "SELECT path_with_namespace FROM projects WHERE instance_id = ? AND project_id = ? AND access_status = 'active'",
    )
    .get(instanceId, projectId) as { path_with_namespace: string } | undefined;

  if (!proj) return null;

  const since = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
  const where = ["instance_id = ?", "project_id = ?", "created_at >= ?"];
  const args: Array<string | number> = [instanceId, projectId, since];
  if (ref && ref !== "all") {
    where.push("ref = ?");
    args.push(ref);
  }

  const rows = db
    .prepare(
      `SELECT status, duration_seconds, created_at FROM pipelines WHERE ${where.join(" AND ")}`,
    )
    .all(...args) as Array<{
    status: string;
    duration_seconds: number | null;
    created_at: string;
  }>;

  return computeMetricsFromRows({
    projectId,
    projectPath: proj.path_with_namespace,
    days,
    ref,
    timeZone: config.DASHBOARD_TIME_ZONE,
    rows,
  });
}
