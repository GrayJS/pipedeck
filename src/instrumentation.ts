export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { getConfig } = await import("@/lib/config");
  const { getDb } = await import("@/lib/db");
  const { logger } = await import("@/lib/logger");
  const { startBackgroundScheduler } = await import("@/lib/services/scheduler");

  const config = getConfig();
  getDb();
  startBackgroundScheduler();

  logger.info(
    {
      demoMode: config.DEMO_MODE,
      gitlabBaseUrl: config.GITLAB_BASE_URL,
      defaultLocale: config.DEFAULT_LOCALE,
    },
    "PipeDeck server instrumentation initialized",
  );
}
