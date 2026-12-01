import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MetricsCharts } from "@/components/metrics-charts";
import { ProjectQuerySelect } from "@/components/project-query-select";
import { listOverviewProjects } from "@/lib/services/dashboard";
import { getProjectMetricsWithBackfill, type MetricDaysWindow } from "@/lib/services/metrics";
import { formatDateTime } from "@/shared/format";

export const dynamic = "force-dynamic";

function formatDuration(sec: number | null): string {
  if (sec === null) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export default async function MetricsPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string; days?: string }>;
}) {
  const t = await getTranslations();
  const sp = await searchParams;
  const overview = listOverviewProjects({ includeAll: true });
  const defaultProjectId = overview.items[0]?.projectId ?? 101;
  const projectId =
    Number.parseInt(sp.projectId ?? String(defaultProjectId), 10) || defaultProjectId;
  const days: MetricDaysWindow = sp.days === "90" ? 90 : sp.days === "30" ? 30 : 7;

  const metrics = await getProjectMetricsWithBackfill(projectId, days);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("metrics.title")}</h1>
          <p className="mono mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
            {metrics?.projectPath ?? `#${projectId}`} · {metrics?.timeZone ?? "UTC"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <ProjectQuerySelect
            basePath="/metrics"
            currentProjectId={projectId}
            extraQuery={`days=${days}`}
            options={overview.items.map((p) => ({
              projectId: p.projectId,
              pathWithNamespace: p.pathWithNamespace,
            }))}
          />
          <div
            className="inline-flex rounded-md border p-0.5"
            style={{ background: "var(--bg)", borderColor: "var(--border)" }}
          >
            {([7, 30, 90] as const).map((d) => (
              <Link
                key={d}
                href={`/metrics?projectId=${projectId}&days=${d}`}
                className="rounded px-3 py-1.5 text-[12.5px] font-medium transition-colors"
                style={{
                  background: days === d ? "var(--surface-active)" : "transparent",
                  color: days === d ? "var(--text)" : "var(--text-2)",
                }}
              >
                {t(`metrics.days${d}`)}
              </Link>
            ))}
          </div>
        </div>
      </header>

      {metrics && (
        <>
          <dl className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <div
              className="pd-card rounded-xl border p-4"
              style={{
                background: "var(--primary-soft)",
                borderColor: "var(--primary-bd)",
              }}
            >
              <dt className="text-[12px]" style={{ color: "var(--text-2)" }}>
                {t("metrics.totalRuns")}
              </dt>
              <dd className="mono mt-1.5 text-2xl font-bold">{metrics.totalRuns}</dd>
            </div>
            <div
              className="pd-card rounded-xl border p-4"
              style={{ background: "var(--surface)", borderColor: "var(--border)" }}
            >
              <dt className="text-[12px]" style={{ color: "var(--text-2)" }}>
                {t("metrics.successRate")}
              </dt>
              <dd className="mono mt-1.5 text-2xl font-bold" style={{ color: "var(--ok-ink)" }}>
                {metrics.successRate !== null ? `${metrics.successRate}%` : "—"}
              </dd>
            </div>
            <div
              className="pd-card rounded-xl border p-4"
              style={{ background: "var(--surface)", borderColor: "var(--border)" }}
            >
              <dt className="text-[12px]" style={{ color: "var(--text-2)" }}>
                {t("metrics.avgDuration")}
              </dt>
              <dd className="mono mt-1.5 text-2xl font-bold">
                {formatDuration(metrics.avgDurationSeconds)}
              </dd>
            </div>
            <div
              className="pd-card rounded-xl border p-4"
              style={{ background: "var(--surface)", borderColor: "var(--border)" }}
            >
              <dt className="text-[12px]" style={{ color: "var(--text-2)" }}>
                {t("metrics.sampleCount")}
              </dt>
              <dd className="mono mt-1.5 text-2xl font-bold">{metrics.durationSampleCount}</dd>
            </div>
          </dl>

          <MetricsCharts
            daily={metrics.daily}
            statusCounts={metrics.statusCounts}
            totalRuns={metrics.totalRuns}
          />

          <div
            className="flex flex-wrap items-center justify-between rounded-xl border px-4 py-3 text-[12.5px]"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            <span style={{ color: "var(--ok-ink)" }}>
              {t("metrics.coverage")}: {metrics.coveredDays} / {metrics.days} d
            </span>
            <span className="mono" style={{ color: "var(--text-3)" }}>
              {formatDateTime(metrics.computedAt)}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
