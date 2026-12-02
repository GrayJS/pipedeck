import { getConfig } from "@/lib/config";
import { decryptSecret, loadConfigEncryptionKey, loadFileSecretKey } from "@/lib/crypto";
import { getDb } from "@/lib/db";
import { GitLabApiError, GitLabClient } from "@/lib/gitlab/client";
import { logger } from "@/lib/logger";
import { publishRealtimeEvent } from "@/lib/realtime/events";

const ACTIVE_STATUSES = new Set([
  "created",
  "waiting_for_resource",
  "preparing",
  "pending",
  "running",
  "manual",
]);

function resolveStoredToken(): string | null {
  const fileSecret = loadFileSecretKey();
  if (fileSecret) return fileSecret;

  const db = getDb();
  const row = db
    .prepare("SELECT encrypted_secret_key FROM monitoring_settings WHERE id = 1")
    .get() as { encrypted_secret_key: string | null } | undefined;

  if (!row?.encrypted_secret_key) return null;
  const key = loadConfigEncryptionKey();
  if (!key) return null;
  return decryptSecret(row.encrypted_secret_key, key);
}

export async function syncProjectIncremental(
  client: GitLabClient,
  instanceId: string,
  projectId: number,
  options?: { forceCiCheck?: boolean },
): Promise<{ updatedCount: number }> {
  const config = getConfig();
  const db = getDb();
  const state = db
    .prepare("SELECT checkpoint_at FROM sync_state WHERE instance_id = ? AND project_id = ?")
    .get(instanceId, projectId) as { checkpoint_at: string | null } | undefined;

  const nowMs = Date.now();
  const windowEnd = new Date(nowMs - 30_000).toISOString();
  const isBaseline = !state?.checkpoint_at;

  let pipelines;
  if (isBaseline) {
    const baselineSince = new Date(
      nowMs - config.GITLAB_BASELINE_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();
    pipelines = await client.listProjectPipelines(projectId, {
      updatedAfter: baselineSince,
      perPage: 50,
      maxPages: 4,
    });
    if (pipelines.length === 0) {
      pipelines = await client.listProjectPipelines(projectId, { perPage: 10, maxPages: 1 });
    }
  } else {
    pipelines = await client.listProjectPipelines(projectId, {
      updatedAfter: new Date(Date.parse(state.checkpoint_at!) - 120_000).toISOString(),
      perPage: 50,
      maxPages: 10,
    });
  }

  let updatedCount = 0;
  const nowIso = new Date().toISOString();
  const activePipelineIds: number[] = [];

  db.exec("BEGIN IMMEDIATE");
  try {
    for (const p of pipelines) {
      const existing = db
        .prepare(
          "SELECT status, updated_at FROM pipelines WHERE instance_id = ? AND project_id = ? AND pipeline_id = ?",
        )
        .get(instanceId, projectId, p.id) as { status: string; updated_at: string } | undefined;

      const isOlder = existing && Date.parse(p.updated_at) < Date.parse(existing.updated_at);
      if (isOlder) continue;

      updatedCount += 1;
      db.prepare(
        `INSERT INTO pipelines (
           instance_id, project_id, pipeline_id, ref, sha, source, status,
           duration_seconds, web_url, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(instance_id, project_id, pipeline_id) DO UPDATE SET
           ref = excluded.ref,
           sha = excluded.sha,
           source = COALESCE(excluded.source, pipelines.source),
           status = excluded.status,
           duration_seconds = COALESCE(excluded.duration_seconds, pipelines.duration_seconds),
           web_url = COALESCE(excluded.web_url, pipelines.web_url),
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

      // Write notification only for non-baseline real-time status transitions
      if (!isBaseline && (!existing || existing.status !== p.status)) {
        const eventKey = `pipeline:${projectId}:${p.id}:${p.status}`;
        db.prepare(
          `INSERT OR IGNORE INTO notification_events (
             event_key, project_id, pipeline_id, status, observed_at
           ) VALUES (?, ?, ?, ?, ?)`,
        ).run(eventKey, projectId, p.id, p.status, nowIso);

        // Same-branch recovery detection: previous pipeline on same ref was failed, current is success
        if (p.status === "success") {
          const prevOnBranch = db
            .prepare(
              `SELECT status FROM pipelines
               WHERE instance_id = ? AND project_id = ? AND ref = ? AND pipeline_id < ?
               ORDER BY pipeline_id DESC LIMIT 1`,
            )
            .get(instanceId, projectId, p.ref, p.id) as { status: string } | undefined;
          if (prevOnBranch?.status === "failed") {
            const recoverKey = `pipeline:${projectId}:${p.id}:recovered`;
            db.prepare(
              `INSERT OR IGNORE INTO notification_events (
                 event_key, project_id, pipeline_id, status, observed_at
               ) VALUES (?, ?, ?, 'recovered', ?)`,
            ).run(recoverKey, projectId, p.id, nowIso);
          }
        }
      }

      // Running timeout detection
      if (p.status === "running") {
        const createdMs = Date.parse(p.created_at);
        const timeoutMs = config.PIPELINE_TIMEOUT_MINUTES * 60 * 1000;
        if (Number.isFinite(createdMs) && nowMs - createdMs > timeoutMs) {
          const timeoutKey = `pipeline:${projectId}:${p.id}:timeout`;
          db.prepare(
            `INSERT OR IGNORE INTO notification_events (
               event_key, project_id, pipeline_id, status, observed_at
             ) VALUES (?, ?, ?, 'timeout', ?)`,
          ).run(timeoutKey, projectId, p.id, nowIso);
        }
      }

      if (ACTIVE_STATUSES.has(p.status) || p.id === pipelines[0]?.id) {
        if (!activePipelineIds.includes(p.id)) {
          activePipelineIds.push(p.id);
        }
      }
    }

    db.prepare(
      `INSERT INTO sync_state (instance_id, project_id, checkpoint_at, last_sync_at, last_error_kind, last_error_message)
       VALUES (?, ?, ?, ?, NULL, NULL)
       ON CONFLICT(instance_id, project_id) DO UPDATE SET
         checkpoint_at = excluded.checkpoint_at,
         last_sync_at = excluded.last_sync_at,
         last_error_kind = NULL,
         last_error_message = NULL`,
    ).run(instanceId, projectId, windowEnd, nowIso);

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  // Verify actual CI config file on default branch (never blindly assume configured from historical pipelines)
  const projMeta = db
    .prepare(
      "SELECT default_branch, ci_config_path, ci_config_status FROM projects WHERE instance_id = ? AND project_id = ?",
    )
    .get(instanceId, projectId) as
    | { default_branch: string | null; ci_config_path: string | null; ci_config_status: string }
    | undefined;

  if (
    projMeta &&
    (isBaseline || options?.forceCiCheck || projMeta.ci_config_status === "unknown")
  ) {
    const detected = await client.checkCiConfigStatus(
      projectId,
      projMeta.default_branch,
      projMeta.ci_config_path,
    );
    if (detected !== projMeta.ci_config_status) {
      db.prepare(
        "UPDATE projects SET ci_config_status = ?, updated_at = ? WHERE instance_id = ? AND project_id = ?",
      ).run(detected, nowIso, instanceId, projectId);
    }
  }

  // Backfill missing duration_seconds for recently completed pipelines (GitLab list API omits duration)
  const missingDurPipelines = pipelines
    .filter(
      (p) => (p.status === "success" || p.status === "failed") && typeof p.duration !== "number",
    )
    .slice(0, 5);
  for (const p of missingDurPipelines) {
    try {
      const existingDur = db
        .prepare(
          "SELECT duration_seconds FROM pipelines WHERE instance_id = ? AND project_id = ? AND pipeline_id = ?",
        )
        .get(instanceId, projectId, p.id) as { duration_seconds: number | null } | undefined;
      if (existingDur && existingDur.duration_seconds !== null) continue;
      const plDetail = await client.getPipelineDetail(projectId, p.id);
      if (typeof plDetail.duration === "number") {
        db.prepare(
          "UPDATE pipelines SET duration_seconds = ? WHERE instance_id = ? AND project_id = ? AND pipeline_id = ?",
        ).run(Math.round(plDetail.duration), instanceId, projectId, p.id);
      }
    } catch {
      // ignore individual duration detail lookup errors
    }
  }

  // Fetch jobs for active/manual pipelines so overview stage progress stays fresh
  for (const pipelineId of activePipelineIds.slice(0, 3)) {
    const jobs = await client.listPipelineJobs(projectId, pipelineId);
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const j of jobs) {
        const statusAt = j.finished_at ?? j.started_at ?? j.created_at ?? nowIso;
        db.prepare(
          `INSERT INTO jobs (
             instance_id, project_id, job_id, pipeline_id, name, stage, status,
             duration_seconds, status_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(instance_id, project_id, job_id) DO UPDATE SET
             status = excluded.status,
             duration_seconds = COALESCE(excluded.duration_seconds, jobs.duration_seconds),
             status_at = excluded.status_at,
             updated_at = excluded.updated_at`,
        ).run(
          instanceId,
          projectId,
          j.id,
          pipelineId,
          j.name,
          j.stage,
          j.status,
          typeof j.duration === "number" ? Math.round(j.duration) : null,
          statusAt,
          nowIso,
        );
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  if (updatedCount > 0) {
    publishRealtimeEvent({ type: "pipeline.updated", projectId });
  }

  return { updatedCount };
}

const globalForSync = globalThis as typeof globalThis & {
  __pipedeckSyncInFlight?: Promise<{
    runId: number;
    projectsChecked: number;
    pipelinesUpdated: number;
    status: "completed" | "skipped" | "failed";
  }> | null;
};

export async function runSyncCycle(triggerType: "manual" | "scheduled"): Promise<{
  runId: number;
  projectsChecked: number;
  pipelinesUpdated: number;
  status: "completed" | "skipped" | "failed";
}> {
  if (globalForSync.__pipedeckSyncInFlight) {
    return globalForSync.__pipedeckSyncInFlight;
  }
  const task = executeSyncCycle(triggerType).finally(() => {
    if (globalForSync.__pipedeckSyncInFlight === task) {
      globalForSync.__pipedeckSyncInFlight = null;
    }
  });
  globalForSync.__pipedeckSyncInFlight = task;
  return task;
}

async function executeSyncCycle(triggerType: "manual" | "scheduled"): Promise<{
  runId: number;
  projectsChecked: number;
  pipelinesUpdated: number;
  status: "completed" | "skipped" | "failed";
}> {
  const config = getConfig();
  const token = resolveStoredToken();
  const db = getDb();
  const startedAt = new Date().toISOString();

  if (!token) {
    return { runId: 0, projectsChecked: 0, pipelinesUpdated: 0, status: "skipped" };
  }

  const insertRun = db
    .prepare("INSERT INTO sync_runs (trigger_type, status, started_at) VALUES (?, 'running', ?)")
    .run(triggerType, startedAt);
  const runId = Number(insertRun.lastInsertRowid);

  const instanceId = new URL(config.GITLAB_BASE_URL).origin;
  const client = new GitLabClient({
    baseUrl: config.GITLAB_BASE_URL,
    token,
    maxConcurrency: config.GITLAB_REQUEST_CONCURRENCY,
  });

  // On manual sync, re-discover any newly created projects inside monitored groups/subgroups
  if (triggerType === "manual") {
    const groupTargets = db
      .prepare(
        "SELECT gitlab_id, include_subgroups FROM monitoring_targets WHERE type = 'group' AND status = 'active'",
      )
      .all() as Array<{ gitlab_id: number; include_subgroups: number }>;

    if (groupTargets.length > 0) {
      const nowIso = new Date().toISOString();
      const upsertDiscovered = db.prepare(
        `INSERT INTO projects (
           instance_id, project_id, name, path_with_namespace, namespace_name,
           default_branch, web_url, ci_config_path, access_status, last_verified_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
         ON CONFLICT(instance_id, project_id) DO UPDATE SET
           name = excluded.name,
           path_with_namespace = excluded.path_with_namespace,
           namespace_name = excluded.namespace_name,
           default_branch = excluded.default_branch,
           web_url = excluded.web_url,
           ci_config_path = COALESCE(excluded.ci_config_path, projects.ci_config_path),
           access_status = 'active',
           last_verified_at = excluded.last_verified_at,
           updated_at = excluded.updated_at`,
      );
      const discoveredIds = new Set<number>();
      let allGroupsSucceeded = true;
      for (const gt of groupTargets) {
        try {
          const discovered = await client.listGroupProjects(
            gt.gitlab_id,
            gt.include_subgroups === 1,
          );
          db.exec("BEGIN IMMEDIATE");
          try {
            for (const proj of discovered) {
              discoveredIds.add(proj.id);
              upsertDiscovered.run(
                instanceId,
                proj.id,
                proj.name,
                proj.path_with_namespace,
                proj.namespace?.full_path ?? proj.namespace?.name ?? "",
                proj.default_branch ?? null,
                proj.web_url ?? null,
                proj.ci_config_path ?? null,
                nowIso,
                nowIso,
              );
            }
            db.exec("COMMIT");
          } catch (err) {
            db.exec("ROLLBACK");
            throw err;
          }
        } catch (err) {
          allGroupsSucceeded = false;
          logger.warn({ err, groupId: gt.gitlab_id }, "Group project re-discovery failed");
        }
      }

      // If every group target succeeded, mark archived/removed repos outside effective scope as 'removed'
      if (allGroupsSucceeded) {
        const explicitProjectTargets = db
          .prepare(
            "SELECT gitlab_id FROM monitoring_targets WHERE type = 'project' AND status = 'active'",
          )
          .all() as Array<{ gitlab_id: number }>;
        for (const pt of explicitProjectTargets) {
          discoveredIds.add(pt.gitlab_id);
        }

        const currentActive = db
          .prepare(
            "SELECT project_id FROM projects WHERE instance_id = ? AND access_status = 'active'",
          )
          .all(instanceId) as Array<{ project_id: number }>;
        const markRemoved = db.prepare(
          "UPDATE projects SET access_status = 'removed', updated_at = ? WHERE instance_id = ? AND project_id = ?",
        );
        let removedCount = 0;
        for (const row of currentActive) {
          if (!discoveredIds.has(row.project_id)) {
            markRemoved.run(nowIso, instanceId, row.project_id);
            removedCount += 1;
          }
        }
        if (removedCount > 0) {
          logger.info(
            { removedCount, discoveredCount: discoveredIds.size },
            "Reconciled removed or archived group projects",
          );
        }
      }
    }
  }

  // Tiered polling on scheduled runs: always check hot/active/recent/unsynced projects,
  // and check cold idle projects only once per GITLAB_RECONCILE_SECONDS.
  const nowMs = Date.now();
  const hotCutoffIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const coldSyncCutoffIso = new Date(nowMs - config.GITLAB_RECONCILE_SECONDS * 1000).toISOString();

  const activeProjects = (
    triggerType === "manual"
      ? db
          .prepare(
            "SELECT project_id FROM projects WHERE instance_id = ? AND access_status = 'active'",
          )
          .all(instanceId)
      : db
          .prepare(
            `SELECT p.project_id
             FROM projects p
             LEFT JOIN sync_state ss
               ON ss.instance_id = p.instance_id AND ss.project_id = p.project_id
             LEFT JOIN pipelines pl
               ON pl.instance_id = p.instance_id
              AND pl.project_id = p.project_id
              AND pl.pipeline_id = (
                SELECT MAX(p2.pipeline_id) FROM pipelines p2
                WHERE p2.instance_id = p.instance_id AND p2.project_id = p.project_id
              )
             WHERE p.instance_id = ? AND p.access_status = 'active'
               AND (
                 ss.last_sync_at IS NULL
                 OR ss.last_sync_at <= ?
                 OR pl.status IN ('created', 'waiting_for_resource', 'preparing', 'pending', 'running', 'manual')
                 OR pl.updated_at >= ?
               )`,
          )
          .all(instanceId, coldSyncCutoffIso, hotCutoffIso)
  ) as Array<{ project_id: number }>;

  let projectsChecked = 0;
  let pipelinesUpdated = 0;
  let lastErrorKind: string | null = null;

  for (const proj of activeProjects) {
    try {
      const { updatedCount } = await syncProjectIncremental(client, instanceId, proj.project_id, {
        forceCiCheck: triggerType === "manual",
      });
      projectsChecked += 1;
      pipelinesUpdated += updatedCount;
    } catch (err) {
      const kind = err instanceof GitLabApiError ? err.kind : "network_error";
      const message = err instanceof Error ? err.message : "Sync failed";
      lastErrorKind = kind;
      db.prepare(
        `INSERT INTO sync_state (instance_id, project_id, last_sync_at, last_error_kind, last_error_message)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(instance_id, project_id) DO UPDATE SET
           last_sync_at = excluded.last_sync_at,
           last_error_kind = excluded.last_error_kind,
           last_error_message = excluded.last_error_message`,
      ).run(instanceId, proj.project_id, new Date().toISOString(), kind, message);

      logger.warn({ projectId: proj.project_id, kind }, "Incremental project sync failed");
      if (kind === "invalid_credentials" || kind === "rate_limited") {
        break;
      }
    }
  }

  const finalStatus = lastErrorKind ? "failed" : "completed";
  db.prepare(
    `UPDATE sync_runs
     SET status = ?, projects_checked = ?, pipelines_updated = ?, error_kind = ?, finished_at = ?
     WHERE id = ?`,
  ).run(
    finalStatus,
    projectsChecked,
    pipelinesUpdated,
    lastErrorKind,
    new Date().toISOString(),
    runId,
  );

  publishRealtimeEvent({ type: "sync.status", status: finalStatus });
  return { runId, projectsChecked, pipelinesUpdated, status: finalStatus };
}

export function getSyncOverview() {
  const db = getDb();
  const recentRuns = db
    .prepare(
      `SELECT id, trigger_type, status, projects_checked, pipelines_updated, error_kind, started_at, finished_at
       FROM sync_runs ORDER BY id DESC LIMIT 10`,
    )
    .all();

  const webhookCoverage = db
    .prepare(
      `SELECT id, target_type, target_gitlab_id, enabled, last_pipeline_event_at, last_job_event_at
       FROM webhook_sources ORDER BY created_at DESC`,
    )
    .all();

  return {
    recentRuns,
    webhookCoverage,
  };
}
