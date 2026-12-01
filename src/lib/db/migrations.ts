import type { DatabaseSync } from "node:sqlite";

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "initial_schema",
    sql: `
      CREATE TABLE IF NOT EXISTS monitoring_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        config_version INTEGER NOT NULL DEFAULT 1,
        credential_source TEXT NOT NULL DEFAULT 'none',
        encrypted_secret_key TEXT,
        last_verified_at TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS monitoring_targets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL,
        gitlab_id INTEGER NOT NULL,
        full_path TEXT NOT NULL,
        include_subgroups INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'pending',
        last_verified_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS monitoring_targets_type_gitlab_id_idx
        ON monitoring_targets(type, gitlab_id);

      CREATE TABLE IF NOT EXISTS webhook_sources (
        id TEXT PRIMARY KEY,
        target_type TEXT NOT NULL,
        target_gitlab_id INTEGER NOT NULL,
        auth_mode TEXT NOT NULL DEFAULT 'secret_token',
        encrypted_secret TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_pipeline_event_at TEXT,
        last_job_event_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS webhook_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_id TEXT NOT NULL,
        delivery_key TEXT NOT NULL,
        event_type TEXT NOT NULL,
        project_id INTEGER,
        pipeline_id INTEGER,
        job_id INTEGER,
        status TEXT NOT NULL,
        event_time TEXT,
        process_state TEXT NOT NULL DEFAULT 'pending',
        error_reason TEXT,
        received_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS webhook_events_source_delivery_idx
        ON webhook_events(source_id, delivery_key);

      CREATE TABLE IF NOT EXISTS projects (
        instance_id TEXT NOT NULL,
        project_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        path_with_namespace TEXT NOT NULL,
        namespace_name TEXT NOT NULL,
        default_branch TEXT,
        web_url TEXT,
        ci_config_status TEXT NOT NULL DEFAULT 'unknown',
        access_status TEXT NOT NULL DEFAULT 'active',
        last_verified_at TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (instance_id, project_id)
      );

      CREATE TABLE IF NOT EXISTS pipelines (
        instance_id TEXT NOT NULL,
        project_id INTEGER NOT NULL,
        pipeline_id INTEGER NOT NULL,
        ref TEXT NOT NULL,
        sha TEXT NOT NULL,
        source TEXT,
        status TEXT NOT NULL,
        commit_title TEXT,
        duration_seconds INTEGER,
        web_url TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (instance_id, project_id, pipeline_id)
      );
      CREATE INDEX IF NOT EXISTS pipelines_project_created_idx
        ON pipelines(instance_id, project_id, created_at);

      CREATE TABLE IF NOT EXISTS jobs (
        instance_id TEXT NOT NULL,
        project_id INTEGER NOT NULL,
        job_id INTEGER NOT NULL,
        pipeline_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        stage TEXT NOT NULL,
        status TEXT NOT NULL,
        environment_name TEXT,
        duration_seconds INTEGER,
        status_at TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (instance_id, project_id, job_id)
      );
      CREATE INDEX IF NOT EXISTS jobs_pipeline_idx
        ON jobs(instance_id, project_id, pipeline_id);

      CREATE TABLE IF NOT EXISTS sync_tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_type TEXT NOT NULL,
        target_key TEXT NOT NULL,
        config_version INTEGER NOT NULL,
        scheduled_at TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT
      );

      CREATE TABLE IF NOT EXISTS notification_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_key TEXT NOT NULL,
        project_id INTEGER NOT NULL,
        pipeline_id INTEGER NOT NULL,
        status TEXT NOT NULL,
        observed_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS notification_events_key_idx
        ON notification_events(event_key);

      CREATE TABLE IF NOT EXISTS action_audit (
        id TEXT PRIMARY KEY,
        token_digest TEXT NOT NULL,
        gitlab_user_id INTEGER NOT NULL,
        project_id INTEGER NOT NULL,
        ref TEXT,
        action TEXT NOT NULL,
        pipeline_id INTEGER,
        job_id INTEGER,
        preview_sha TEXT,
        actual_sha TEXT,
        variable_keys TEXT,
        outcome TEXT NOT NULL,
        message TEXT,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS action_audit_token_digest_idx
        ON action_audit(token_digest);
    `,
  },
  {
    version: 2,
    name: "sync_state_and_runs",
    sql: `
      CREATE TABLE IF NOT EXISTS sync_state (
        instance_id TEXT NOT NULL,
        project_id INTEGER NOT NULL,
        checkpoint_at TEXT,
        backfill_completed_at TEXT,
        last_sync_at TEXT,
        last_error_kind TEXT,
        last_error_message TEXT,
        webhook_needs_check INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (instance_id, project_id)
      );

      CREATE TABLE IF NOT EXISTS sync_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        trigger_type TEXT NOT NULL,
        status TEXT NOT NULL,
        projects_checked INTEGER NOT NULL DEFAULT 0,
        pipelines_updated INTEGER NOT NULL DEFAULT 0,
        error_kind TEXT,
        started_at TEXT NOT NULL,
        finished_at TEXT
      );
    `,
  },
  {
    version: 3,
    name: "ci_config_path_and_actor_audit",
    sql: `
      ALTER TABLE projects ADD COLUMN ci_config_path TEXT;
      ALTER TABLE action_audit ADD COLUMN gitlab_username TEXT;
    `,
  },
];

export function runMigrations(db: DatabaseSync): number {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set<number>(
    (db.prepare("SELECT version FROM schema_migrations").all() as Array<{ version: number }>).map(
      (r) => r.version,
    ),
  );

  let appliedCount = 0;
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(migration.sql);
      db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(
        migration.version,
        migration.name,
        new Date().toISOString(),
      );
      db.exec("COMMIT");
      appliedCount += 1;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  return appliedCount;
}
