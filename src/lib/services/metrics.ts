import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import { GitLabClient } from "@/lib/gitlab/client";
import { resolveActiveSecretKey } from "@/lib/services/monitoring";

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
  backfillWarning?: string | null;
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

export function getAggregateMetrics(options?: {
  days?: MetricDaysWindow;
  group?: string;
  ref?: string;
}): ProjectMetricsView {
  const config = getConfig();
  const days = options?.days ?? 7;
  const group = options?.group && options.group !== "all" ? options.group : null;
  const ref = options?.ref ?? "all";

  if (config.DEMO_MODE) {
    const mult = group ? 2 : 4;
    const dayScale = days === 7 ? 1 : days === 30 ? 4 : 11;
    const passed = 22 * mult * dayScale;
    const failed = 2 * mult * dayScale;
    const canceled = 2 * mult * dayScale;
    const manual = 1 * mult * dayScale;
    return {
      projectId: 0,
      projectPath: group ?? "All Monitored Projects",
      days,
      ref,
      timeZone: config.DASHBOARD_TIME_ZONE,
      totalRuns: passed + failed + canceled + manual,
      successCount: passed,
      failedCount: failed,
      successRate: Number(((passed / Math.max(1, passed + failed)) * 100).toFixed(1)),
      avgDurationSeconds: 196,
      durationSampleCount: passed + failed,
      coveredDays: days,
      daily: [
        { date: "11-20", passed: 2 * mult, failed: 0, other: 1 * mult },
        { date: "11-21", passed: 4 * mult, failed: 1 * mult, other: 0 },
        { date: "11-22", passed: 2 * mult, failed: 0, other: 1 * mult },
        { date: "11-23", passed: 4 * mult, failed: 0, other: 0 },
        { date: "11-24", passed: 3 * mult, failed: 0, other: 0 },
        { date: "11-25", passed: 3 * mult, failed: 1 * mult, other: 0 },
        { date: "11-26", passed: 4 * mult, failed: 0, other: 2 * mult },
      ],
      statusCounts: {
        success: passed,
        failed,
        canceled,
        manual,
      },
      computedAt: "2026-11-26T14:32:08.000Z",
    };
  }

  const db = getDb();
  const instanceId = new URL(config.GITLAB_BASE_URL).origin;
  const since = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();

  const where = ["pl.instance_id = ?", "p.access_status = 'active'", "pl.created_at >= ?"];
  const args: Array<string | number> = [instanceId, since];

  if (group) {
    where.push("(p.namespace_name = ? OR p.namespace_name LIKE ?)");
    args.push(group, `${group}/%`);
  }
  if (ref && ref !== "all") {
    where.push("pl.ref = ?");
    args.push(ref);
  }

  const rows = db
    .prepare(
      `SELECT pl.status, pl.duration_seconds, pl.created_at
       FROM pipelines pl
       INNER JOIN projects p
         ON p.instance_id = pl.instance_id AND p.project_id = pl.project_id
       WHERE ${where.join(" AND ")}`,
    )
    .all(...args) as Array<{
    status: string;
    duration_seconds: number | null;
    created_at: string;
  }>;

  return computeMetricsFromRows({
    projectId: 0,
    projectPath: group ?? "ALL_PROJECTS",
    days,
    ref,
    timeZone: config.DASHBOARD_TIME_ZONE,
    rows,
  });
}

const globalForBackfill = globalThis as typeof globalThis & {
  __pipedeckMetricsBackfill?: Map<string, number>;
};

export async function getProjectMetricsWithBackfill(
  projectId: number,
  days: MetricDaysWindow = 7,
  ref = "all",
): Promise<ProjectMetricsView | null> {
  const config = getConfig();
  if (config.DEMO_MODE) {
    return getProjectMetrics(projectId, days, ref);
  }

  const db = getDb();
  const instanceId = new URL(config.GITLAB_BASE_URL).origin;
  const active = db
    .prepare(
      "SELECT project_id FROM projects WHERE instance_id = ? AND project_id = ? AND access_status = 'active'",
    )
    .get(instanceId, projectId);
  if (!active) return null;

  if (!globalForBackfill.__pipedeckMetricsBackfill) {
    globalForBackfill.__pipedeckMetricsBackfill = new Map();
  }
  const cacheKey = `${instanceId}:${projectId}:${days}`;
  const lastBackfill = globalForBackfill.__pipedeckMetricsBackfill.get(cacheKey) ?? 0;
  const token = resolveActiveSecretKey();
  let backfillWarning: string | null = null;

  if (token) {
    const client = new GitLabClient({
      baseUrl: config.GITLAB_BASE_URL,
      token,
      maxConcurrency: config.GITLAB_REQUEST_CONCURRENCY,
    });

    // 1. Backfill older pipelines when requested window exceeds baseline days
    if (days > config.GITLAB_BASELINE_DAYS && Date.now() - lastBackfill > 10 * 60 * 1000) {
      try {
        const since = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
        const pipelines = await client.listProjectPipelines(projectId, {
          updatedAfter: since,
          perPage: 100,
          maxPages: 10,
        });
        if (pipelines.length >= 1000) {
          backfillWarning = `Reached 1,000-pipeline backfill cap for ${days}d window`;
        }
        db.exec("BEGIN IMMEDIATE");
        try {
          for (const p of pipelines) {
            db.prepare(
              `INSERT INTO pipelines (
                 instance_id, project_id, pipeline_id, ref, sha, source, status,
                 duration_seconds, web_url, created_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(instance_id, project_id, pipeline_id) DO UPDATE SET
                 status = excluded.status,
                 duration_seconds = COALESCE(excluded.duration_seconds, pipelines.duration_seconds),
                 updated_at = excluded.updated_at`,
            ).run(
              instanceId,
              projectId,
              p.id,
              p.ref,
              p.sha,
              p.source ?? null,
              p.status,
              typeof p.duration === "number" ? Math.round(p.duration) : null,
              p.web_url ?? null,
              p.created_at,
              p.updated_at,
            );
          }
          db.exec("COMMIT");
        } catch (err) {
          db.exec("ROLLBACK");
          throw err;
        }
        globalForBackfill.__pipedeckMetricsBackfill.set(cacheKey, Date.now());
      } catch {
        backfillWarning = "GitLab history backfill failed; showing locally synced records only";
      }
    }

    // 2. Backfill missing duration_seconds from GitLab pipeline detail endpoint (list endpoint omits duration)
    try {
      const since = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
      const missingDurationRows = db
        .prepare(
          `SELECT pipeline_id FROM pipelines
           WHERE instance_id = ? AND project_id = ? AND created_at >= ?
             AND status IN ('success', 'failed') AND duration_seconds IS NULL
           ORDER BY pipeline_id DESC LIMIT 30`,
        )
        .all(instanceId, projectId, since) as Array<{ pipeline_id: number }>;

      if (missingDurationRows.length > 0) {
        const updateDur = db.prepare(
          `UPDATE pipelines SET duration_seconds = ?
           WHERE instance_id = ? AND project_id = ? AND pipeline_id = ?`,
        );
        await Promise.all(
          missingDurationRows.map(async (row) => {
            try {
              const detail = await client.getPipelineDetail(projectId, row.pipeline_id);
              if (typeof detail.duration === "number") {
                updateDur.run(Math.round(detail.duration), instanceId, projectId, row.pipeline_id);
              }
            } catch {
              // ignore individual pipeline detail fetch failures
            }
          }),
        );
      }
    } catch {
      // ignore duration backfill errors
    }
  }

  const result = getProjectMetrics(projectId, days, ref);
  if (result && backfillWarning) {
    return { ...result, backfillWarning };
  }
  return result;
}
