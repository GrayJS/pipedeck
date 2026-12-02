import os from "node:os";
import path from "node:path";
import { z } from "zod";

export interface ActionTargetRule {
  project: string | number;
  refs?: string[];
  actions?: Array<"create" | "retry" | "cancel" | "play">;
}

const actionTargetRuleSchema = z.object({
  project: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  refs: z.array(z.string().trim().min(1)).optional(),
  actions: z.array(z.enum(["create", "retry", "cancel", "play"])).optional(),
});

const envSchema = z.object({
  DEMO_MODE: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  GITLAB_BASE_URL: z.string().url().default("https://gitlab.example.com"),
  GITLAB_SECRET_KEY_FILE: z.string().optional(),
  DASHBOARD_CONFIG_KEY_FILE: z.string().optional(),
  DASHBOARD_SETTINGS_ADMIN_IDS: z
    .string()
    .optional()
    .transform((v) =>
      v
        ? v
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    ),
  DASHBOARD_ORIGIN: z.string().url().default("http://127.0.0.1:3000"),
  GITLAB_WEBHOOK_PUBLIC_ORIGIN: z.string().url().optional(),
  GITLAB_OAUTH_CLIENT_ID: z.string().optional(),
  GITLAB_OAUTH_CLIENT_SECRET: z.string().optional(),
  GITLAB_ACTION_TARGETS: z
    .string()
    .optional()
    .transform((v): ActionTargetRule[] | null => {
      if (v === undefined || v.trim() === "") return null;
      const parsed = JSON.parse(v) as unknown;
      return z.array(actionTargetRuleSchema).parse(parsed);
    }),
  GITLAB_BASELINE_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  PIPELINE_TIMEOUT_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),
  GITLAB_REQUEST_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(4),
  GITLAB_REQUESTS_PER_MINUTE: z.coerce.number().int().min(10).max(2000).default(240),
  GITLAB_POLL_SECONDS: z.coerce.number().int().min(10).max(600).default(30),
  GITLAB_RECONCILE_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  GITLAB_JOB_TRACE_ENABLED: z
    .string()
    .optional()
    .transform((v) => v !== "false"),
  DASHBOARD_TIME_ZONE: z.string().default("UTC"),
  DEFAULT_LOCALE: z.enum(["zh-CN", "en"]).default("zh-CN"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  LOG_DIR: z.string().optional(),
  LOG_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(14),
  DATA_DIR: z
    .string()
    .optional()
    .transform((v) => v || path.join(os.homedir(), ".pipedeck", "data")),
});

export type AppConfig = z.infer<typeof envSchema> & {
  dbPath: string;
  logDir: string;
};

let cachedConfig: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (cachedConfig) return cachedConfig;
  const parsed = envSchema.parse(process.env);
  const resolvedDataDir = path.resolve(parsed.DATA_DIR);
  const resolvedLogDir = parsed.LOG_DIR
    ? path.resolve(parsed.LOG_DIR)
    : path.join(resolvedDataDir, "logs");
  cachedConfig = {
    ...parsed,
    DATA_DIR: resolvedDataDir,
    dbPath: path.join(resolvedDataDir, "pipedeck.db"),
    logDir: resolvedLogDir,
  };
  return cachedConfig;
}

export function resetConfigCacheForTest(): void {
  cachedConfig = null;
}
