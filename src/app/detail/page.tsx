import { getTranslations } from "next-intl/server";
import { DetailBoard } from "@/components/detail-board";
import { getPipelineDetailWithLiveJobs, listOverviewProjects } from "@/lib/services/dashboard";

export const dynamic = "force-dynamic";

export default async function DetailPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string; pipelineId?: string }>;
}) {
  const t = await getTranslations("detail");
  const sp = await searchParams;
  const overview = listOverviewProjects();
  const fallbackProject = overview.items.find((p) => p.pipelineId !== null) ?? overview.items[0];

  const projectId =
    Number.parseInt(sp.projectId ?? String(fallbackProject?.projectId ?? 101), 10) || 101;
  const pipelineId =
    Number.parseInt(sp.pipelineId ?? String(fallbackProject?.pipelineId ?? 4821), 10) || 4821;

  const detail = await getPipelineDetailWithLiveJobs(projectId, pipelineId);
  if (!detail) {
    return (
      <div
        className="rounded-xl border p-6 text-[13.5px]"
        style={{ background: "var(--surface)", borderColor: "var(--border)" }}
      >
        {t("notFound")}
      </div>
    );
  }

  return <DetailBoard key={`${detail.projectId}-${detail.pipelineId}`} detail={detail} />;
}
