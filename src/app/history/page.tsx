import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ProjectQuerySelect } from "@/components/project-query-select";
import { listOverviewProjects, listProjectPipelineHistory } from "@/lib/services/dashboard";
import { formatDateTime } from "@/shared/format";

export const dynamic = "force-dynamic";

function formatDuration(sec: number | null): string {
  if (sec === null) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string; ref?: string; status?: string }>;
}) {
  const t = await getTranslations();
  const sp = await searchParams;
  const overview = listOverviewProjects({ includeAll: true });
  const defaultProjectId = overview.items[0]?.projectId ?? 101;
  const projectId =
    Number.parseInt(sp.projectId ?? String(defaultProjectId), 10) || defaultProjectId;

  const history = listProjectPipelineHistory(projectId, {
    ref: sp.ref,
    status: sp.status,
  });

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
                history.items.map((row) => (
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
