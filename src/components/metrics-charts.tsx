"use client";

import { useTranslations } from "next-intl";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DailyMetricPoint } from "@/lib/services/metrics";

interface MetricsChartsProps {
  daily: DailyMetricPoint[];
  statusCounts: Record<string, number>;
  totalRuns: number;
}

const STATUS_THEME_MAP: Record<string, { color: string; bg: string; bd: string; ink: string }> = {
  success: { color: "var(--ok)", bg: "var(--ok-soft)", bd: "var(--ok-bd)", ink: "var(--ok-ink)" },
  failed: {
    color: "var(--err)",
    bg: "var(--err-soft)",
    bd: "var(--err-bd)",
    ink: "var(--err-ink)",
  },
  manual: {
    color: "var(--warn)",
    bg: "var(--warn-soft)",
    bd: "var(--warn-bd)",
    ink: "var(--warn-ink)",
  },
  running: {
    color: "var(--run)",
    bg: "var(--run-soft)",
    bd: "var(--run-bd)",
    ink: "var(--run-ink)",
  },
  canceled: {
    color: "var(--text-3)",
    bg: "var(--neutral-soft)",
    bd: "var(--neutral-bd)",
    ink: "var(--text-2)",
  },
  skipped: {
    color: "var(--text-3)",
    bg: "var(--neutral-soft)",
    bd: "var(--neutral-bd)",
    ink: "var(--text-2)",
  },
};

interface CustomBarTooltipProps {
  active?: boolean;
  label?: string;
  payload?: Array<{
    dataKey?: string;
    name?: string;
    value?: number;
    color?: string;
  }>;
}

function CustomBarTooltip({ active, label, payload }: CustomBarTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const total = payload.reduce((acc, item) => acc + (Number(item.value) || 0), 0);
  return (
    <div
      className="rounded-lg border px-3 py-2.5 text-[12px] shadow-xl backdrop-blur-md"
      style={{
        background: "var(--surface)",
        borderColor: "var(--border-strong)",
        color: "var(--text)",
      }}
    >
      <div className="mono mb-1.5 flex items-center justify-between gap-4 font-semibold">
        <span>{label}</span>
        <span style={{ color: "var(--text-3)" }}>Total {total}</span>
      </div>
      <div className="flex flex-col gap-1">
        {payload.map((entry) => (
          <div key={String(entry.dataKey)} className="flex items-center justify-between gap-5">
            <span className="inline-flex items-center gap-1.5" style={{ color: "var(--text-2)" }}>
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ background: entry.color }}
              />
              {entry.name}
            </span>
            <span className="mono font-semibold">{entry.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MetricsCharts({ daily, statusCounts, totalRuns }: MetricsChartsProps) {
  const t = useTranslations();

  const pieData = Object.entries(statusCounts)
    .filter(([, count]) => count > 0)
    .map(([status, value]) => {
      const theme = STATUS_THEME_MAP[status] ?? STATUS_THEME_MAP.canceled;
      return {
        status,
        name: t(`status.${status}`),
        value,
        ...theme,
      };
    });

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      {/* Stacked Bar Chart */}
      <section
        className="flex flex-col rounded-xl border p-5"
        style={{
          background: "var(--surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">{t("metrics.dailyChart")}</h2>
          <div className="flex items-center gap-4 text-[12px]" style={{ color: "var(--text-2)" }}>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--ok)" }} />
              {t("status.success")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--err)" }} />
              {t("status.failed")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--text-3)" }} />
              {t("status.canceled")} / {t("status.manual")}
            </span>
          </div>
        </div>

        <div className="min-h-[280px] w-full flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={daily} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barSize={28}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="date"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--text-3)", fontSize: 12, fontFamily: "var(--font-mono)" }}
                dy={6}
              />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--text-3)", fontSize: 12, fontFamily: "var(--font-mono)" }}
              />
              <Tooltip
                content={<CustomBarTooltip />}
                cursor={{ fill: "var(--surface-hover)", opacity: 0.6 }}
              />
              <Bar
                dataKey="passed"
                name={t("status.success")}
                stackId="runs"
                fill="var(--ok)"
                radius={[0, 0, 4, 4]}
              />
              <Bar dataKey="failed" name={t("status.failed")} stackId="runs" fill="var(--err)" />
              <Bar
                dataKey="other"
                name={t("status.manual")}
                stackId="runs"
                fill="var(--text-3)"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Donut + Horizontal Distribution */}
      <section
        className="flex flex-col rounded-xl border p-5"
        style={{
          background: "var(--surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <h2 className="mb-2 text-[15px] font-semibold">{t("metrics.distribution")}</h2>
        <div className="relative mx-auto h-36 w-36">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                dataKey="value"
                nameKey="name"
                innerRadius={44}
                outerRadius={62}
                paddingAngle={3}
                stroke="none"
              >
                {pieData.map((entry) => (
                  <Cell key={entry.status} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  background: "var(--surface)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "var(--text)",
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="mono text-xl font-bold">{totalRuns}</span>
            <span className="text-[11px]" style={{ color: "var(--text-3)" }}>
              {t("metrics.totalRuns")}
            </span>
          </div>
        </div>

        <dl className="mt-4 flex flex-col gap-3">
          {pieData.map((item) => {
            const pct = totalRuns > 0 ? Math.round((item.value / totalRuns) * 100) : 0;
            return (
              <div key={item.status} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <dt>
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium"
                      style={{
                        background: item.bg,
                        borderColor: item.bd,
                        color: item.ink,
                      }}
                    >
                      <span
                        className="inline-block h-1.5 w-1.5 rounded-full"
                        style={{ background: item.color }}
                      />
                      {item.name}
                    </span>
                  </dt>
                  <dd className="mono font-semibold">
                    {item.value}{" "}
                    <span className="font-normal" style={{ color: "var(--text-3)" }}>
                      ({pct}%)
                    </span>
                  </dd>
                </div>
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full"
                  style={{ background: "var(--bg-subtle)" }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pct}%`, background: item.color }}
                  />
                </div>
              </div>
            );
          })}
        </dl>
      </section>
    </div>
  );
}
