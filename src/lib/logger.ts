import os from "node:os";
import path from "node:path";
import pino from "pino";
import { DailyRotatingLogStream } from "@/lib/log-rotator";

const level = process.env.LOG_LEVEL ?? "info";

function resolveLogDir(): string {
  if (process.env.LOG_DIR) return path.resolve(/*turbopackIgnore: true*/ process.env.LOG_DIR);
  const dataDir = process.env.DATA_DIR || path.join(os.homedir(), ".pipedeck", "data");
  return path.join(path.resolve(/*turbopackIgnore: true*/ dataDir), "logs");
}

function resolveRetentionDays(): number {
  const parsed = Number.parseInt(process.env.LOG_RETENTION_DAYS ?? "14", 10);
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 365 ? parsed : 14;
}

const globalForLogStream = globalThis as typeof globalThis & {
  __pipedeckLogStream?: DailyRotatingLogStream;
};

export function getRotatingLogStream(): DailyRotatingLogStream | null {
  if (process.env.VITEST || process.env.LOG_TO_FILE === "false") {
    return null;
  }
  if (!globalForLogStream.__pipedeckLogStream) {
    globalForLogStream.__pipedeckLogStream = new DailyRotatingLogStream({
      logDir: resolveLogDir(),
      retentionDays: resolveRetentionDays(),
      timeZone: process.env.DASHBOARD_TIME_ZONE || "UTC",
    });
  }
  return globalForLogStream.__pipedeckLogStream;
}

const fileStream = getRotatingLogStream();

const destination = fileStream
  ? pino.multistream([{ stream: process.stdout }, { stream: fileStream }])
  : undefined;

export const logger = pino(
  {
    level,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers['private-token']",
        "req.headers['x-gitlab-token']",
        "req.headers.cookie",
        "*.token",
        "*.secret",
        "*.password",
        "*.secretKey",
        "*.clientSecret",
        "*.variables.*.value",
      ],
      censor: "[REDACTED]",
    },
  },
  destination,
);
