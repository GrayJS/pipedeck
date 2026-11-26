import { getConfig } from "@/lib/config";
import { logger } from "@/lib/logger";
import { runSyncCycle } from "@/lib/services/sync";

type SchedulerState = {
  timer: ReturnType<typeof setInterval> | null;
  running: boolean;
};

const globalForScheduler = globalThis as typeof globalThis & {
  __pipedeckScheduler?: SchedulerState;
};

export function startBackgroundScheduler(): void {
  const config = getConfig();
  if (config.DEMO_MODE || process.env.VITEST) {
    return;
  }

  if (globalForScheduler.__pipedeckScheduler?.timer) {
    clearInterval(globalForScheduler.__pipedeckScheduler.timer);
  }

  const state: SchedulerState = { timer: null, running: false };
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
  globalForScheduler.__pipedeckScheduler = state;
  logger.info(
    { intervalSeconds: config.GITLAB_POLL_SECONDS },
    "Background polling scheduler started",
  );
}

export function stopBackgroundScheduler(): void {
  const state = globalForScheduler.__pipedeckScheduler;
  if (state?.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
}
