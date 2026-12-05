import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PipelineIdJump } from "@/components/pipeline-id-jump";
import { ProjectQuerySelect } from "@/components/project-query-select";
import { listOverviewProjects, listProjectPipelineHistory } from "@/lib/services/dashboard";
import { formatDateTime } from "@/shared/format";

export const dynamic = "force-dynamic";

function historyStatusStyle(status: string) {
  switch (status) {
    case "success":
      return { bg: "var(--ok-soft)", bd: "var(--ok-bd)", ink: "var(--ok-ink)", dot: "var(--ok)" };
    case "manual":
      return {
        bg: "var(--warn-soft)",
        bd: "var(--warn-bd)",
        ink: "var(--warn-ink)",
        dot: "var(--warn)",
      };
    case "running":
      return {
        bg: "var(--run-soft)",
        bd: "var(--run-bd)",
        ink: "var(--run-ink)",
        dot: "var(--run)",
      };
    case "failed":
      return {
        bg: "var(--err-soft)",
        bd: "var(--err-bd)",
        ink: "var(--err-ink)",
        dot: "var(--err)",
      };
    default:
      return {
        bg: "var(--neutral-soft)",
        bd: "var(--neutral-bd)",
        ink: "var(--text-2)",
        dot: "var(--text-3)",
      };
  }
}

function formatDuration(sec: number | null): string {
  if (sec === null) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    projectId?: string;
    ref?: string;
    status?: string;
    page?: string;
    pageSize?: string;
  }>;
}) {
  const t = await getTranslations();
  const sp = await searchParams;
  const overview = listOverviewProjects({ includeAll: true });
  const defaultProjectId = overview.items[0]?.projectId ?? 101;
  const projectId =
    Number.parseInt(sp.projectId ?? String(defaultProjectId), 10) || defaultProjectId;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(10, Number.parseInt(sp.pageSize ?? "25", 10) || 25));

  const history = listProjectPipelineHistory(projectId, {
    ref: sp.ref,
    status: sp.status,
    page,
    pageSize,
  });

  const total = history?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);

  function buildPageHref(nextPage: number) {
    const qs = new URLSearchParams({ projectId: String(projectId), page: String(nextPage) });
    if (sp.ref) qs.set("ref", sp.ref);
    if (sp.status) qs.set("status", sp.status);
    if (sp.pageSize) qs.set("pageSize", String(pageSize));
    return `/history?${qs.toString()}`;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2 text-[12.5px]" style={{ color: "var(--text-3)" }}>
        <Link href="/">{t("nav.overview")}</Link>
        <span>/</span>
        <strong className="mono" style={{ color: "var(--text)" }}>
          {history?.projectPath ?? `#${projectId}`}
        </strong>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("history.title")}</h1>
          <p className="mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
            {t("history.description")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <ProjectQuerySelect
            basePath="/history"
            currentProjectId={projectId}
            options={overview.items.map((p) => ({
              projectId: p.projectId,
              pathWithNamespace: p.pathWithNamespace,
            }))}
          />
          <PipelineIdJump projectId={projectId} />
          <Link
            href={`/metrics?projectId=${projectId}`}
            className="inline-flex h-9 items-center rounded-md border px-3 text-[13px] font-medium"
            style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
          >
            {t("nav.metrics")}
          </Link>
        </div>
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
                className="border-b text-[11px] font-semibold tracking-wider whitespace-nowrap uppercase"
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
              {!history || history.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-8 text-center text-[13px]"
                    style={{ color: "var(--text-3)" }}
                  >
                    {t("history.empty")}
                  </td>
                </tr>
              ) : (
                history.items.map((row) => {
                  const st = historyStatusStyle(row.status);
                  return (
                    <tr
                      key={row.pipelineId}
                      className="pd-row border-b last:border-b-0"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <td className="mono px-4 py-3 font-semibold">#{row.pipelineId}</td>
                      <td className="px-4 py-3">
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap"
                          style={{ background: st.bg, borderColor: st.bd, color: st.ink }}
                        >
                          {row.status === "running" ? (
                            <span className="pd-ping-dot" style={{ color: st.dot }} />
                          ) : (
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ background: st.dot }}
                            />
                          )}
                          {t(`status.${row.status}`)}
                        </span>
                      </td>
                      <td className="mono px-4 py-3">{row.ref}</td>
                      <td className="px-4 py-3">
                        <span className="mono" style={{ color: "var(--primary-ink)" }}>
                          {row.sha.slice(0, 7)}
                        </span>
                        {row.commitTitle && (
                          <span className="ml-2" style={{ color: "var(--text-2)" }}>
                            {row.commitTitle}
                          </span>
                        )}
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
                          href={`/detail?projectId=${row.projectId}&pipelineId=${row.pipelineId}`}
                          className="text-[12.5px] font-medium"
                          style={{ color: "var(--primary-ink)" }}
                        >
                          {t("history.viewDetail")} →
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {total > 0 && (
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-[12.5px]"
            style={{ borderColor: "var(--border)", color: "var(--text-2)" }}
          >
            <span className="mono">
              {t("overview.paginationSummary", { total, page: safePage, totalPages })}
            </span>
            <div className="flex items-center gap-2">
              {safePage > 1 ? (
                <Link
                  href={buildPageHref(safePage - 1)}
                  className="inline-flex h-8 items-center rounded-md border px-2.5 text-[12.5px] font-medium"
                  style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
                >
                  {t("overview.prevPage")}
                </Link>
              ) : (
                <span
                  className="inline-flex h-8 items-center rounded-md border px-2.5 text-[12.5px] opacity-40"
                  style={{ borderColor: "var(--border)" }}
                >
                  {t("overview.prevPage")}
                </span>
              )}
              {safePage < totalPages ? (
                <Link
                  href={buildPageHref(safePage + 1)}
                  className="inline-flex h-8 items-center rounded-md border px-2.5 text-[12.5px] font-medium"
                  style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
                >
                  {t("overview.nextPage")}
                </Link>
              ) : (
                <span
                  className="inline-flex h-8 items-center rounded-md border px-2.5 text-[12.5px] opacity-40"
                  style={{ borderColor: "var(--border)" }}
                >
                  {t("overview.nextPage")}
                </span>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
