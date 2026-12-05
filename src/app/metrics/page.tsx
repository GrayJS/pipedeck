import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MetricsCharts } from "@/components/metrics-charts";
import { MetricsScopeSelect } from "@/components/metrics-scope-select";
import { listOverviewProjects } from "@/lib/services/dashboard";
import {
  getAggregateMetrics,
  getProjectMetricsWithBackfill,
  type MetricDaysWindow,
} from "@/lib/services/metrics";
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
  searchParams: Promise<{ projectId?: string; group?: string; days?: string }>;
}) {
  const t = await getTranslations();
  const sp = await searchParams;
  const overview = listOverviewProjects({ includeAll: true });
  const days: MetricDaysWindow = sp.days === "90" ? 90 : sp.days === "30" ? 30 : 7;

  const parsedProjectId = sp.projectId ? Number.parseInt(sp.projectId, 10) : NaN;
  const hasProjectId = Number.isFinite(parsedProjectId) && parsedProjectId > 0;
  const selectedGroup = !hasProjectId && sp.group?.trim() ? sp.group.trim() : null;

  const metrics = hasProjectId
    ? await getProjectMetricsWithBackfill(parsedProjectId, days)
    : getAggregateMetrics({ days, group: selectedGroup ?? undefined });

  const currentScopeValue = hasProjectId
    ? `project:${parsedProjectId}`
    : selectedGroup
      ? `group:${selectedGroup}`
      : "all";

  const scopeDisplayName = hasProjectId
    ? (metrics?.projectPath ?? `#${parsedProjectId}`)
    : selectedGroup
      ? `${t("metrics.groupPrefix")} · ${selectedGroup}`
      : t("metrics.allProjectsScope", { count: overview.items.length });

  function buildDaysHref(nextDays: MetricDaysWindow): string {
    if (hasProjectId) return `/metrics?projectId=${parsedProjectId}&days=${nextDays}`;
    if (selectedGroup)
      return `/metrics?group=${encodeURIComponent(selectedGroup)}&days=${nextDays}`;
    return `/metrics?days=${nextDays}`;
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">{t("metrics.title")}</h1>
          <p
            className="mono mt-1 truncate text-[13px]"
            style={{ color: "var(--text-2)" }}
            title={scopeDisplayName}
          >
            {scopeDisplayName} · {metrics?.timeZone ?? "UTC"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <MetricsScopeSelect
            currentScopeValue={currentScopeValue}
            days={days}
            groups={overview.groups}
            projects={overview.items.map((p) => ({
              projectId: p.projectId,
              name: p.name,
              pathWithNamespace: p.pathWithNamespace,
            }))}
          />
          <div
            className="inline-flex rounded-lg border p-0.5"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            {([7, 30, 90] as const).map((d) => (
              <Link
                key={d}
                href={buildDaysHref(d)}
                className="rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors"
                style={{
                  background: days === d ? "var(--primary-soft)" : "transparent",
                  color: days === d ? "var(--primary-ink)" : "var(--text-2)",
                  fontWeight: days === d ? 600 : 500,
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
          {metrics.backfillWarning && (
            <div
              className="rounded-xl border px-4 py-2.5 text-[12.5px]"
              style={{
                background: "var(--warn-soft)",
                borderColor: "var(--warn-bd)",
                color: "var(--warn-ink)",
              }}
            >
              {metrics.backfillWarning}
            </div>
          )}
          <dl className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <div
              className="pd-card rounded-xl border p-4"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border)",
                borderTopWidth: "2px",
                borderTopColor: "var(--primary)",
                boxShadow: "var(--shadow-card)",
              }}
            >
              <dt
                className="text-[11px] font-semibold tracking-wider uppercase"
                style={{ color: "var(--text-3)" }}
              >
                {t("metrics.totalRuns")}
              </dt>
              <dd className="mono mt-1.5 text-2xl font-bold">{metrics.totalRuns}</dd>
            </div>
            <div
              className="pd-card rounded-xl border p-4"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border)",
                borderTopWidth: "2px",
                borderTopColor: "var(--ok)",
                boxShadow: "var(--shadow-card)",
              }}
            >
              <dt
                className="text-[11px] font-semibold tracking-wider uppercase"
                style={{ color: "var(--text-3)" }}
              >
                {t("metrics.successRate")}
              </dt>
              <dd className="mono mt-1.5 text-2xl font-bold" style={{ color: "var(--ok-ink)" }}>
                {metrics.successRate !== null ? `${metrics.successRate}%` : "—"}
              </dd>
            </div>
            <div
              className="pd-card rounded-xl border p-4"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border)",
                boxShadow: "var(--shadow-card)",
              }}
            >
              <dt
                className="text-[11px] font-semibold tracking-wider uppercase"
                style={{ color: "var(--text-3)" }}
              >
                {t("metrics.avgDuration")}
              </dt>
              <dd className="mono mt-1.5 text-2xl font-bold">
                {formatDuration(metrics.avgDurationSeconds)}
              </dd>
            </div>
            <div
              className="pd-card rounded-xl border p-4"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border)",
                boxShadow: "var(--shadow-card)",
              }}
            >
              <dt
                className="text-[11px] font-semibold tracking-wider uppercase"
                style={{ color: "var(--text-3)" }}
              >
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
