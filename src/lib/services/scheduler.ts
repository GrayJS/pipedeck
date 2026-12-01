import { getConfig } from "@/lib/config";
import { compressPreviousLogs } from "@/lib/log-rotator";
import { getRotatingLogStream, logger } from "@/lib/logger";
import { runSyncCycle } from "@/lib/services/sync";

type SchedulerState = {
  timer: ReturnType<typeof setInterval> | null;
  logTimer: ReturnType<typeof setInterval> | null;
  running: boolean;
};

const globalForScheduler = globalThis as typeof globalThis & {
  __pipedeckScheduler?: SchedulerState;
};

async function runLogMaintenance(): Promise<void> {
  const config = getConfig();
  const stream = getRotatingLogStream();
  const result = stream
    ? await stream.rotateIfNeeded()
    : await compressPreviousLogs({
        logDir: config.logDir,
        retentionDays: config.LOG_RETENTION_DAYS,
        timeZone: config.DASHBOARD_TIME_ZONE,
      });

  if (result.compressed.length > 0 || result.pruned.length > 0) {
    logger.info(
      { compressed: result.compressed, pruned: result.pruned },
      "Daily log compression and retention maintenance completed",
    );
  }
}

export function startBackgroundScheduler(): void {
  const config = getConfig();
  if (process.env.VITEST) {
    return;
  }

  if (globalForScheduler.__pipedeckScheduler?.timer) {
    clearInterval(globalForScheduler.__pipedeckScheduler.timer);
  }
  if (globalForScheduler.__pipedeckScheduler?.logTimer) {
    clearInterval(globalForScheduler.__pipedeckScheduler.logTimer);
  }

  const state: SchedulerState = { timer: null, logTimer: null, running: false };

  // Compress any uncompressed previous-day logs on startup and every 15 minutes
  void runLogMaintenance().catch((err) => {
    logger.warn({ err }, "Initial log compression check failed");
  });
  state.logTimer = setInterval(
    () => {
      void runLogMaintenance().catch((err) => {
        logger.warn({ err }, "Periodic log compression check failed");
      });
    },
    15 * 60 * 1000,
  );
  state.logTimer.unref?.();

  if (!config.DEMO_MODE) {
    const intervalMs = Math.max(config.GITLAB_POLL_SECONDS, 15) * 1000;
    state.timer = setInterval(async () => {
      if (state.running) return;
      state.running = true;
      try {
        await runSyncCycle("scheduled");
      } catch (err) {
        logger.error({ err }, "Scheduled sync cycle failed");
      } finally {
        state.running = false;
      }
    }, intervalMs);
    state.timer.unref?.();
  }

  globalForScheduler.__pipedeckScheduler = state;
  logger.info(
    {
      intervalSeconds: config.DEMO_MODE ? null : config.GITLAB_POLL_SECONDS,
      logDir: config.logDir,
      logRetentionDays: config.LOG_RETENTION_DAYS,
    },
    "Background scheduler and daily log rotation started",
  );
}

export function stopBackgroundScheduler(): void {
  const state = globalForScheduler.__pipedeckScheduler;
  if (state?.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
  if (state?.logTimer) {
    clearInterval(state.logTimer);
    state.logTimer = null;
  }
}
