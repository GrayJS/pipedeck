import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import "@/app/globals.css";
import zhCN from "../messages/zh-CN.json";
import enUS from "../messages/en.json";
import packageJson from "../package.json";
import { AppShell } from "@/components/app-shell";
import { OverviewBoard } from "@/components/overview-board";
import { DetailBoard } from "@/components/detail-board";
import { MetricsCharts } from "@/components/metrics-charts";
import { OperationsBoard } from "@/components/operations-board";
import { NotificationsBoard } from "@/components/notifications-board";
import { MonitoringPanel } from "@/components/monitoring-panel";
import { formatDateTime } from "@/shared/format";
import Link from "./shims/next-link";
import { subscribeRefresh, useHashLocation } from "./shims/next-navigation";
import {
  DEMO_GROUPS,
  DEMO_HISTORY,
  DEMO_PROJECTS,
  getDemoLocale,
  getDemoMetrics,
  getDemoPipelineDetail,
  getInitialDemoAudit,
  getInitialDemoMonitoring,
  getInitialDemoNotifications,
  installDemoRuntime,
  subscribeDemoLocale,
  type DemoLocale,
} from "./demo-api";

installDemoRuntime();

function formatDuration(sec: number | null): string {
  if (sec === null) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function DemoHistoryView({ search }: { search: string }) {
  const t = useTranslations();
  const params = new URLSearchParams(search);
  const projectId = Number.parseInt(params.get("projectId") ?? "101", 10) || 101;
  const proj = DEMO_PROJECTS.find((p) => p.projectId === projectId) ?? DEMO_PROJECTS[0];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2 text-[12.5px]" style={{ color: "var(--text-3)" }}>
        <Link href="/">{t("nav.overview")}</Link>
        <span>/</span>
        <strong className="mono" style={{ color: "var(--text)" }}>
          {proj.pathWithNamespace}
        </strong>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("history.title")}</h1>
          <p className="mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
            {t("history.description")}
          </p>
        </div>
        <Link
          href={`/metrics?projectId=${proj.projectId}`}
          className="inline-flex h-9 items-center rounded-md border px-3 text-[13px] font-medium"
          style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
        >
          {t("nav.metrics")}
        </Link>
      </header>

      <section
        className="overflow-hidden rounded-xl border"
        style={{
          background: "var(--surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead>
              <tr
                className="border-b text-[11.5px] font-semibold whitespace-nowrap"
                style={{
                  background: "var(--bg-subtle)",
                  borderColor: "var(--border)",
                  color: "var(--text-3)",
                }}
              >
                <th className="px-4 py-2.5">{t("history.colPipeline")}</th>
                <th className="px-4 py-2.5">{t("history.colStatus")}</th>
                <th className="px-4 py-2.5">{t("history.colRef")}</th>
                <th className="px-4 py-2.5">{t("history.colCommit")}</th>
                <th className="px-4 py-2.5">{t("history.colSource")}</th>
                <th className="px-4 py-2.5">{t("history.colCreated")}</th>
                <th className="px-4 py-2.5">{t("history.colDuration")}</th>
                <th className="px-4 py-2.5 text-right">{t("history.colAction")}</th>
              </tr>
            </thead>
            <tbody>
              {DEMO_HISTORY.map((row) => (
                <tr
                  key={row.pipelineId}
                  className="border-b last:border-b-0"
                  style={{ borderColor: "var(--border)" }}
                >
                  <td className="mono px-4 py-3 font-semibold">#{row.pipelineId}</td>
                  <td className="px-4 py-3 text-[12.5px]">{t(`status.${row.status}`)}</td>
                  <td className="mono px-4 py-3">{row.ref}</td>
                  <td className="px-4 py-3">
                    <span className="mono" style={{ color: "var(--primary-ink)" }}>
                      {row.sha.slice(0, 7)}
                    </span>
                    <span className="ml-2" style={{ color: "var(--text-2)" }}>
                      {row.commitTitle}
                    </span>
                  </td>
                  <td className="mono px-4 py-3" style={{ color: "var(--text-2)" }}>
                    {row.source}
                  </td>
                  <td className="mono px-4 py-3" style={{ color: "var(--text-2)" }}>
                    {formatDateTime(row.createdAt)}
                  </td>
                  <td className="mono px-4 py-3" style={{ color: "var(--text-2)" }}>
                    {formatDuration(row.durationSeconds)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/detail?projectId=${proj.projectId}&pipelineId=${row.pipelineId}`}
                      className="text-[12.5px] font-medium"
                      style={{ color: "var(--primary-ink)" }}
                    >
                      {t("history.viewDetail")} →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function DemoMetricsView({ search }: { search: string }) {
  const t = useTranslations();
  const params = new URLSearchParams(search);
  const projectId = Number.parseInt(params.get("projectId") ?? "101", 10) || 101;
  const days: 7 | 30 | 90 =
    params.get("days") === "90" ? 90 : params.get("days") === "30" ? 30 : 7;
  const metrics = getDemoMetrics(projectId, days);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("metrics.title")}</h1>
          <p className="mono mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
            {metrics.projectPath} · {metrics.timeZone}
          </p>
        </div>
        <div
          className="inline-flex rounded-md border p-0.5"
          style={{ background: "var(--bg)", borderColor: "var(--border)" }}
        >
          <Link
            href={`/metrics?projectId=${projectId}&days=7`}
            className="rounded px-3 py-1.5 text-[12.5px] font-medium transition-colors"
            style={{
              background: days === 7 ? "var(--surface-active)" : "transparent",
              color: days === 7 ? "var(--text)" : "var(--text-2)",
            }}
          >
            {t("metrics.days7")}
          </Link>
          <Link
            href={`/metrics?projectId=${projectId}&days=30`}
            className="rounded px-3 py-1.5 text-[12.5px] font-medium transition-colors"
            style={{
              background: days === 30 ? "var(--surface-active)" : "transparent",
              color: days === 30 ? "var(--text)" : "var(--text-2)",
            }}
          >
            {t("metrics.days30")}
          </Link>
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div
          className="pd-card rounded-xl border p-4"
          style={{ background: "var(--primary-soft)", borderColor: "var(--primary-bd)" }}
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
    </div>
  );
}

function DemoApp() {
  const [locale, setLocale] = useState<DemoLocale>(getDemoLocale);
  const [, setTick] = useState(0);
  const { pathname, search } = useHashLocation();

  useEffect(() => {
    const unsubLocale = subscribeDemoLocale(setLocale);
    const unsubRefresh = subscribeRefresh(() => setTick((t) => t + 1));
    return () => {
      unsubLocale();
      unsubRefresh();
    };
  }, []);

  const messages = locale === "en" ? enUS : zhCN;

  function renderRoute() {
    if (pathname === "/history") return <DemoHistoryView search={search} />;
    if (pathname === "/detail") {
      const params = new URLSearchParams(search);
      const projectId = Number.parseInt(params.get("projectId") ?? "101", 10) || 101;
      const pipelineId = Number.parseInt(params.get("pipelineId") ?? "4821", 10) || 4821;
      return <DetailBoard detail={getDemoPipelineDetail(projectId, pipelineId)} />;
    }
    if (pathname === "/metrics") return <DemoMetricsView search={search} />;
    if (pathname === "/operations") {
      return <OperationsBoard projects={DEMO_PROJECTS} initialAudit={getInitialDemoAudit()} />;
    }
    if (pathname === "/notifications") {
      return <NotificationsBoard initialItems={getInitialDemoNotifications()} />;
    }
    if (pathname === "/monitoring") {
      return <MonitoringPanel initialView={getInitialDemoMonitoring()} />;
    }
    return <OverviewBoard items={DEMO_PROJECTS} groups={DEMO_GROUPS} />;
  }

  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <AppShell
        instanceHost="gitlab.example.com"
        demoMode={true}
        initialTheme="light"
        appVersion={`v${packageJson.version}`}
      >
        {renderRoute()}
      </AppShell>
    </NextIntlClientProvider>
  );
}

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <DemoApp />
    </React.StrictMode>,
  );
}
