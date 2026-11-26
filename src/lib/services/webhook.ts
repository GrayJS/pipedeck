import crypto from "node:crypto";
import { getConfig } from "@/lib/config";
import { decryptSecret, encryptSecret, loadConfigEncryptionKey } from "@/lib/crypto";
import { getDb } from "@/lib/db";
import { logger } from "@/lib/logger";
import { publishRealtimeEvent } from "@/lib/realtime/events";
import { MissingConfigKeyError } from "@/lib/services/monitoring";

export const MAX_WEBHOOK_BODY_BYTES = 512 * 1024; // 512 KiB

export interface WebhookSourceRecord {
  id: string;
  target_type: "group" | "project";
  target_gitlab_id: number;
  auth_mode: "secret_token" | "hmac";
  encrypted_secret: string;
  enabled: number;
  last_pipeline_event_at: string | null;
  last_job_event_at: string | null;
}

export type WebhookIngestOutcome =
  | { kind: "accepted"; deduplicated: boolean; applied: boolean; eventType: string }
  | { kind: "not_found" }
  | { kind: "unauthorized" }
  | { kind: "out_of_scope" }
  | { kind: "unsupported_event" };

export function createWebhookSource(params: {
  targetType: "group" | "project";
  targetGitlabId: number;
  authMode?: "secret_token" | "hmac";
  secret?: string;
}): { id: string; secret: string; authMode: "secret_token" | "hmac" } {
  const key = loadConfigEncryptionKey();
  if (!key) throw new MissingConfigKeyError();

  const id = crypto.randomBytes(12).toString("hex");
  const secret = params.secret?.trim() || crypto.randomBytes(24).toString("hex");
  const authMode = params.authMode ?? "secret_token";
  const encrypted = encryptSecret(secret, key);
  const now = new Date().toISOString();

  const db = getDb();
  db.prepare(
    `INSERT INTO webhook_sources (
      id, target_type, target_gitlab_id, auth_mode, encrypted_secret, enabled, created_at
    ) VALUES (?, ?, ?, ?, ?, 1, ?)`,
  ).run(id, params.targetType, params.targetGitlabId, authMode, encrypted, now);

  return { id, secret, authMode };
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyWebhookAuth(
  source: WebhookSourceRecord,
  secret: string,
  headers: Headers,
  rawBody: string,
): boolean {
  if (source.auth_mode === "hmac") {
    const sig = headers.get("x-gitlab-webhook-signature")?.trim();
    if (!sig) return false;
    const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
    return timingSafeEqualString(sig.replace(/^sha256=/i, ""), expected);
  }

  const token = headers.get("x-gitlab-token")?.trim();
  if (!token) return false;
  return timingSafeEqualString(token, secret);
}

function toIsoOrNow(raw: unknown): string {
  if (typeof raw === "string" && raw.trim()) {
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  }
  return new Date().toISOString();
}

export function ingestGitLabWebhook(params: {
  sourceId: string;
  headers: Headers;
  rawBody: string;
}): WebhookIngestOutcome {
  const db = getDb();
  const source = db
    .prepare(
      `SELECT id, target_type, target_gitlab_id, auth_mode, encrypted_secret, enabled,
              last_pipeline_event_at, last_job_event_at
       FROM webhook_sources WHERE id = ?`,
    )
    .get(params.sourceId) as WebhookSourceRecord | undefined;

  if (!source || source.enabled !== 1) {
    return { kind: "not_found" };
  }

  const key = loadConfigEncryptionKey();
  if (!key) throw new MissingConfigKeyError();
  const secret = decryptSecret(source.encrypted_secret, key);

  if (!verifyWebhookAuth(source, secret, params.headers, params.rawBody)) {
    logger.warn({ sourceId: source.id }, "Rejected GitLab webhook due to invalid credential");
    return { kind: "unauthorized" };
  }

  const payload = JSON.parse(params.rawBody) as Record<string, unknown>;
  const objectKind = typeof payload.object_kind === "string" ? payload.object_kind : "";
  if (objectKind !== "pipeline" && objectKind !== "build") {
    return { kind: "unsupported_event" };
  }

  const projectObj = (payload.project ?? {}) as Record<string, unknown>;
  const projectId =
    typeof projectObj.id === "number"
      ? projectObj.id
      : typeof payload.project_id === "number"
        ? payload.project_id
        : null;

  if (!projectId) {
    return { kind: "out_of_scope" };
  }

  // Verify project is within active monitoring scope
  const config = getConfig();
  const instanceId = new URL(config.GITLAB_BASE_URL).origin;
  const activeProject = db
    .prepare(
      "SELECT project_id FROM projects WHERE instance_id = ? AND project_id = ? AND access_status = 'active'",
    )
    .get(instanceId, projectId) as { project_id: number } | undefined;

  if (!activeProject) {
    return { kind: "out_of_scope" };
  }

  // Compute idempotent delivery key (never persist rawBody or variables)
  const headerId =
    params.headers.get("x-gitlab-event-uuid")?.trim() ||
    params.headers.get("idempotency-key")?.trim() ||
    params.headers.get("webhook-id")?.trim();

  const deliveryKey =
    headerId ||
    `sha256:${crypto.createHash("sha256").update(params.rawBody, "utf8").digest("hex").slice(0, 32)}`;

  const now = new Date().toISOString();

  if (objectKind === "pipeline") {
    const attrs = (payload.object_attributes ?? {}) as Record<string, unknown>;
    const commit = (payload.commit ?? {}) as Record<string, unknown>;
    const pipelineId = typeof attrs.id === "number" ? attrs.id : null;
    const status = typeof attrs.status === "string" ? attrs.status : "unknown";
    const ref = typeof attrs.ref === "string" ? attrs.ref : "";
    const sha = typeof attrs.sha === "string" ? attrs.sha : "";
    const sourceField = typeof attrs.source === "string" ? attrs.source : null;
    const duration = typeof attrs.duration === "number" ? Math.round(attrs.duration) : null;
    const createdAt = toIsoOrNow(attrs.created_at);
    const eventTime = toIsoOrNow(attrs.finished_at ?? attrs.updated_at ?? attrs.created_at);
    const commitTitle = typeof commit.title === "string" ? commit.title : null;

    if (!pipelineId) return { kind: "unsupported_event" };

    let deduplicated = false;
    let applied = false;

    db.exec("BEGIN IMMEDIATE");
    try {
      const insertEvt = db
        .prepare(
          `INSERT OR IGNORE INTO webhook_events (
            source_id, delivery_key, event_type, project_id, pipeline_id, job_id,
            status, event_time, process_state, received_at
          ) VALUES (?, ?, 'pipeline', ?, ?, NULL, ?, ?, 'processed', ?)`,
        )
        .run(source.id, deliveryKey, projectId, pipelineId, status, eventTime, now);

      if (insertEvt.changes === 0) {
        deduplicated = true;
      } else {
        const existing = db
          .prepare(
            "SELECT status, updated_at FROM pipelines WHERE instance_id = ? AND project_id = ? AND pipeline_id = ?",
          )
          .get(instanceId, projectId, pipelineId) as
          { status: string; updated_at: string } | undefined;

        const isOlder = existing && Date.parse(eventTime) < Date.parse(existing.updated_at);

        if (!isOlder) {
          applied = true;
          db.prepare(
            `INSERT INTO pipelines (
               instance_id, project_id, pipeline_id, ref, sha, source, status,
               commit_title, duration_seconds, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(instance_id, project_id, pipeline_id) DO UPDATE SET
               ref = excluded.ref,
               sha = excluded.sha,
               source = COALESCE(excluded.source, pipelines.source),
               status = excluded.status,
               commit_title = COALESCE(excluded.commit_title, pipelines.commit_title),
               duration_seconds = COALESCE(excluded.duration_seconds, pipelines.duration_seconds),
               updated_at = excluded.updated_at`,
          ).run(
            instanceId,
            projectId,
            pipelineId,
            ref,
            sha,
            sourceField,
            status,
            commitTitle,
            duration,
            createdAt,
            eventTime,
          );

          if (!existing || existing.status !== status) {
            const eventKey = `pipeline:${projectId}:${pipelineId}:${status}`;
            db.prepare(
              `INSERT OR IGNORE INTO notification_events (
                 event_key, project_id, pipeline_id, status, observed_at
               ) VALUES (?, ?, ?, ?, ?)`,
            ).run(eventKey, projectId, pipelineId, status, now);
          }
        }

        db.prepare("UPDATE webhook_sources SET last_pipeline_event_at = ? WHERE id = ?").run(
          now,
          source.id,
        );
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    if (applied) {
      publishRealtimeEvent({
        type: "pipeline.updated",
        projectId,
        pipelineId,
        status,
      });
    }

    return { kind: "accepted", deduplicated, applied, eventType: "pipeline" };
  }

  // Job Hook (object_kind === 'build')
  const jobId = typeof payload.build_id === "number" ? payload.build_id : null;
  const pipelineId = typeof payload.pipeline_id === "number" ? payload.pipeline_id : null;
  const jobName = typeof payload.build_name === "string" ? payload.build_name : "";
  const stage = typeof payload.build_stage === "string" ? payload.build_stage : "";
  const status = typeof payload.build_status === "string" ? payload.build_status : "unknown";
  const duration =
    typeof payload.build_duration === "number" ? Math.round(payload.build_duration) : null;
  const envObj = (payload.environment ?? {}) as Record<string, unknown>;
  const environmentName = typeof envObj.name === "string" ? envObj.name : null;
  const eventTime = toIsoOrNow(
    payload.build_finished_at ?? payload.build_started_at ?? payload.build_created_at,
  );

  if (!jobId || !pipelineId) return { kind: "unsupported_event" };

  let deduplicated = false;
  let applied = false;

  db.exec("BEGIN IMMEDIATE");
  try {
    const insertEvt = db
      .prepare(
        `INSERT OR IGNORE INTO webhook_events (
          source_id, delivery_key, event_type, project_id, pipeline_id, job_id,
          status, event_time, process_state, received_at
        ) VALUES (?, ?, 'job', ?, ?, ?, ?, ?, 'processed', ?)`,
      )
      .run(source.id, deliveryKey, projectId, pipelineId, jobId, status, eventTime, now);

    if (insertEvt.changes === 0) {
      deduplicated = true;
    } else {
      const existing = db
        .prepare(
          "SELECT status_at FROM jobs WHERE instance_id = ? AND project_id = ? AND job_id = ?",
        )
        .get(instanceId, projectId, jobId) as { status_at: string | null } | undefined;

      const isOlder = existing?.status_at && Date.parse(eventTime) < Date.parse(existing.status_at);

      if (!isOlder) {
        applied = true;
        db.prepare(
          `INSERT INTO jobs (
             instance_id, project_id, job_id, pipeline_id, name, stage, status,
             environment_name, duration_seconds, status_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(instance_id, project_id, job_id) DO UPDATE SET
             status = excluded.status,
             environment_name = COALESCE(excluded.environment_name, jobs.environment_name),
             duration_seconds = COALESCE(excluded.duration_seconds, jobs.duration_seconds),
             status_at = excluded.status_at,
             updated_at = excluded.updated_at`,
        ).run(
          instanceId,
          projectId,
          jobId,
          pipelineId,
          jobName,
          stage,
          status,
          environmentName,
          duration,
          eventTime,
          now,
        );
      }

      db.prepare("UPDATE webhook_sources SET last_job_event_at = ? WHERE id = ?").run(
        now,
        source.id,
      );
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  if (applied) {
    publishRealtimeEvent({
      type: "job.updated",
      projectId,
      pipelineId,
      jobId,
      status,
    });
  }

  return { kind: "accepted", deduplicated, applied, eventType: "job" };
}
