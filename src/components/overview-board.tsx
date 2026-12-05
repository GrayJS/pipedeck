"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ExternalLink, Eye, EyeOff, Plus, RefreshCw, Search, Star } from "lucide-react";
import { StageStepper } from "@/components/stage-stepper";
import { PdSelect } from "@/components/ui/select";
import type { ProjectOverviewItem } from "@/lib/services/dashboard";
import { formatDateTime } from "@/shared/format";

const PIN_KEY = "pipedeck-pinned-projects";
const HIDE_KEY = "pipedeck-hidden-projects";

function statusStyle(status: string) {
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

function formatShortTime(iso: string | null): string {
  return formatDateTime(iso);
}

interface OverviewBoardProps {
  items: ProjectOverviewItem[];
  groups: string[];
}

export function OverviewBoard({ items, groups }: OverviewBoardProps) {
  const t = useTranslations();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("all");
  const [ciFilter, setCiFilter] = useState("all");
  const [status, setStatus] = useState("all");
  const [showHidden, setShowHidden] = useState(false);
  const [expandAttention, setExpandAttention] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [syncing, setSyncing] = useState(false);

  const [pinnedIds, setPinnedIds] = useState<number[]>(() => {
    if (typeof window === "undefined") return [101, 102];
    try {
      const saved = localStorage.getItem(PIN_KEY);
      return saved ? (JSON.parse(saved) as number[]) : [101, 102];
    } catch {
      return [101, 102];
    }
  });

  const [hiddenIds, setHiddenIds] = useState<number[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = localStorage.getItem(HIDE_KEY);
      return saved ? (JSON.parse(saved) as number[]) : [];
    } catch {
      return [];
    }
  });

  // Subscribe to SSE real-time updates
  useEffect(() => {
    const es = new EventSource("/api/v1/events");
    const onUpdate = () => router.refresh();
    es.addEventListener("pipeline.updated", onUpdate);
    es.addEventListener("job.updated", onUpdate);
    return () => {
      es.removeEventListener("pipeline.updated", onUpdate);
      es.removeEventListener("job.updated", onUpdate);
      es.close();
    };
  }, [router]);

  function togglePin(projectId: number) {
    setPinnedIds((prev) => {
      const next = prev.includes(projectId)
        ? prev.filter((id) => id !== projectId)
        : [...prev, projectId];
      localStorage.setItem(PIN_KEY, JSON.stringify(next));
      return next;
    });
  }

  function toggleHide(projectId: number) {
    setHiddenIds((prev) => {
      const next = prev.includes(projectId)
        ? prev.filter((id) => id !== projectId)
        : [...prev, projectId];
      localStorage.setItem(HIDE_KEY, JSON.stringify(next));
      return next;
    });
  }

  async function triggerSync() {
    setSyncing(true);
    try {
      await fetch("/api/v1/sync", { method: "POST" });
      router.refresh();
    } finally {
      setTimeout(() => setSyncing(false), 500);
    }
  }

  const ciBase = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (!showHidden && hiddenIds.includes(item.projectId)) return false;
      if (group !== "all" && item.group !== group) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.pathWithNamespace.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, query, group, showHidden, hiddenIds]);

  const ciCounts = useMemo(() => {
    const counts = { all: ciBase.length, configured: 0, missing: 0, unknown: 0 };
    for (const item of ciBase) {
      if (item.ciConfigStatus === "configured") counts.configured += 1;
      else if (item.ciConfigStatus === "missing") counts.missing += 1;
      else counts.unknown += 1;
    }
    return counts;
  }, [ciBase]);

  const visibleBase = useMemo(() => {
    if (ciFilter === "all") return ciBase;
    return ciBase.filter((item) => item.ciConfigStatus === ciFilter);
  }, [ciBase, ciFilter]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: visibleBase.length };
    for (const item of visibleBase) {
      counts[item.status] = (counts[item.status] ?? 0) + 1;
    }
    return counts;
  }, [visibleBase]);

  const displayed = useMemo(() => {
    const list =
      status === "all"
        ? visibleBase
        : status === "attention"
          ? visibleBase.filter((item) => item.status === "failed" || item.status === "manual")
          : visibleBase.filter((item) => item.status === status);
    return [...list].sort((a, b) => {
      const aPin = pinnedIds.includes(a.projectId) ? 0 : 1;
      const bPin = pinnedIds.includes(b.projectId) ? 0 : 1;
      return aPin - bPin;
    });
  }, [visibleBase, status, pinnedIds]);

  function handleKpiClick(targetStatus: "all" | "running" | "attention" | "success") {
    const next = targetStatus !== "all" && status === targetStatus ? "all" : targetStatus;
    setStatus(next);
    setPage(1);
    document
      .getElementById("overview-projects-matrix")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const totalPages = Math.max(1, Math.ceil(displayed.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return displayed.slice(start, start + pageSize);
  }, [displayed, safePage, pageSize]);

  const attention = useMemo(() => {
    const priority: Record<string, number> = { failed: 0, manual: 1, running: 2 };
    return items
      .filter((p) => ["manual", "failed", "running"].includes(p.status))
      .filter((p) => !hiddenIds.includes(p.projectId))
      .sort((a, b) => {
        const aPin = pinnedIds.includes(a.projectId) ? 0 : 1;
        const bPin = pinnedIds.includes(b.projectId) ? 0 : 1;
        if (aPin !== bPin) return aPin - bPin;
        const aPri = priority[a.status] ?? 9;
        const bPri = priority[b.status] ?? 9;
        if (aPri !== bPri) return aPri - bPri;
        return (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "");
      });
  }, [items, hiddenIds, pinnedIds]);

  const MAX_ATTENTION_DEFAULT = 3;
  const displayedAttention = expandAttention
    ? attention.slice(0, 9)
    : attention.slice(0, MAX_ATTENTION_DEFAULT);

  const filterKeys = ["all", "manual", "running", "failed", "success", "none"] as const;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("overview.title")}</h1>
          <p className="mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
            {t("overview.description")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={triggerSync}
            disabled={syncing}
            className="pd-btn inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium disabled:opacity-50"
            style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {t("overview.syncNow")}
          </button>
          <Link
            href="/operations"
            className="pd-btn inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-[13px] font-medium text-white"
            style={{ background: "var(--primary)" }}
          >
            <Plus className="h-4 w-4" />
            {t("overview.createPipeline")}
          </Link>
        </div>
      </header>

      {/* 4-Column Interactive KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(
          [
            {
              key: "all" as const,
              label: t("overview.kpiTotal"),
              value: items.length,
              dot: null,
              valueColor: undefined,
              activeBorder: "var(--primary)",
              activeRing: "var(--primary-bd)",
            },
            {
              key: "running" as const,
              label: t("overview.kpiRunning"),
              value: items.filter((p) => p.status === "running").length,
              dot: "var(--run)",
              valueColor: "var(--run-ink)",
              activeBorder: "var(--run)",
              activeRing: "var(--run-bd)",
            },
            {
              key: "attention" as const,
              label: t("overview.kpiAttention"),
              value: items.filter((p) => p.status === "failed" || p.status === "manual").length,
              dot: "var(--err)",
              valueColor: "var(--err-ink)",
              activeBorder: "var(--err)",
              activeRing: "var(--err-bd)",
            },
            {
              key: "success" as const,
              label: t("overview.kpiHealthy"),
              value: items.filter((p) => p.status === "success").length,
              dot: "var(--ok)",
              valueColor: "var(--ok-ink)",
              activeBorder: "var(--ok)",
              activeRing: "var(--ok-bd)",
            },
          ] as const
        ).map((kpi) => {
          const isActive = status === kpi.key;
          return (
            <button
              key={kpi.key}
              type="button"
              onClick={() => handleKpiClick(kpi.key)}
              aria-pressed={isActive}
              className="pd-card group flex cursor-pointer flex-col rounded-xl border px-4 py-3.5 text-left"
              style={{
                background: "var(--surface)",
                borderColor: isActive ? kpi.activeBorder : "var(--border)",
                boxShadow: isActive
                  ? `0 0 0 1px ${kpi.activeRing}, var(--shadow-card)`
                  : "var(--shadow-card)",
              }}
            >
              <span
                className="flex w-full items-center justify-between text-[11px] font-semibold tracking-wider uppercase"
                style={{ color: "var(--text-3)" }}
              >
                <span className="inline-flex items-center gap-1.5">
                  {kpi.dot && (
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: kpi.dot }} />
                  )}
                  {kpi.label}
                </span>
                <span
                  className="text-[12px] opacity-0 transition-opacity group-hover:opacity-100"
                  style={{ color: "var(--text-2)" }}
                >
                  →
                </span>
              </span>
              <span
                className="mono mt-1.5 text-2xl font-bold"
                style={kpi.valueColor ? { color: kpi.valueColor } : undefined}
              >
                {kpi.value}
              </span>
            </button>
          );
        })}
      </div>

      {attention.length > 0 && (
        <section>
          <div
            className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]"
            style={{ color: "var(--text-2)" }}
          >
            <span className="font-semibold">
              {t("overview.attentionTitle")} ({attention.length})
            </span>
            <div className="flex items-center gap-3 text-[12px]" style={{ color: "var(--text-3)" }}>
              {attention.length > MAX_ATTENTION_DEFAULT && (
                <>
                  <span>
                    {t("overview.attentionCapHint", { shown: displayedAttention.length })}
                  </span>
                  <button
                    type="button"
                    onClick={() => setExpandAttention((v) => !v)}
                    className="font-medium hover:underline"
                    style={{ color: "var(--primary-ink)" }}
                  >
                    {expandAttention
                      ? t("overview.attentionCollapse")
                      : t("overview.attentionShowMore", { count: Math.min(attention.length, 9) })}
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {displayedAttention.map((project, idx) => {
              const st = statusStyle(project.status);
              return (
                <article
                  key={project.projectId}
                  className="pd-card pd-enter flex min-w-0 flex-col gap-2.5 overflow-hidden rounded-xl border p-4"
                  style={{
                    animationDelay: `${idx * 55}ms`,
                    background: "var(--surface)",
                    borderColor: "var(--border)",
                    borderLeftWidth: "3px",
                    borderLeftColor: st.dot,
                    boxShadow: "var(--shadow-card)",
                  }}
                >
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className="mono truncate text-[14.5px] font-bold"
                          title={project.name}
                        >
                          {project.name}
                        </span>
                        <a
                          href={project.repoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={t("overview.openRepo")}
                          aria-label={t("overview.openRepo")}
                          className="shrink-0 opacity-65 transition-opacity hover:opacity-100"
                          style={{ color: "var(--text-2)" }}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                      <div
                        className="mono mt-0.5 truncate text-[12px]"
                        style={{ color: "var(--text-3)" }}
                        title={project.pathWithNamespace}
                      >
                        {project.group}
                      </div>
                      <div className="mono text-[11.5px]" style={{ color: "var(--text-3)" }}>
                        {project.ref} · #{project.pipelineId}
                      </div>
                    </div>
                    <span
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-medium whitespace-nowrap"
                      style={{ background: st.bg, borderColor: st.bd, color: st.ink }}
                    >
                      {project.status === "running" ? (
                        <span className="pd-ping-dot" style={{ color: st.dot }} />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: st.dot }} />
                      )}
                      {t(`status.${project.status}`)}
                    </span>
                  </div>
                  <div className="mt-1 overflow-x-auto pb-0.5">
                    <StageStepper stages={project.stages} />
                  </div>
                  <div
                    className="mono mt-auto flex items-center justify-between pt-1 text-[12px]"
                    style={{ color: "var(--text-3)" }}
                  >
                    <span>{formatShortTime(project.updatedAt)}</span>
                    <Link
                      href={`/detail?projectId=${project.projectId}&pipelineId=${project.pipelineId}`}
                      className="font-sans font-medium"
                      style={{ color: "var(--primary-ink)" }}
                    >
                      {t("overview.viewDetail")} →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section
        id="overview-projects-matrix"
        className="scroll-mt-20 rounded-xl border"
        style={{
          background: "var(--surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3"
          style={{ borderColor: "var(--border)" }}
        >
          <h2 className="text-[15px] font-semibold">{t("overview.allProjects")}</h2>
          <div className="flex items-center gap-3">
            {hiddenIds.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHidden((v) => !v)}
                className="inline-flex items-center gap-1 text-[12px]"
                style={{ color: "var(--text-3)" }}
              >
                {showHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{hiddenIds.length} hidden</span>
              </button>
            )}
            <span className="mono text-[12px]" style={{ color: "var(--text-3)" }}>
              {displayed.length} / {items.length}
            </span>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-60">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2"
                style={{ color: "var(--text-3)" }}
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("overview.searchPlaceholder")}
                className="pd-input w-full !pl-8.5"
              />
            </div>
            <PdSelect
              className="w-full sm:w-40"
              ariaLabel={t("overview.allGroups")}
              value={group}
              onChange={setGroup}
              options={[
                { value: "all", label: t("overview.allGroups") },
                ...groups.map((g) => ({ value: g, label: g })),
              ]}
            />
            <PdSelect
              className="w-full sm:w-48"
              ariaLabel={t("overview.colCiConfig")}
              value={ciFilter}
              onChange={setCiFilter}
              options={[
                { value: "all", label: `${t("overview.ciAll")} (${ciCounts.all})` },
                {
                  value: "configured",
                  label: `${t("overview.ciConfigured")} (${ciCounts.configured})`,
                },
                { value: "missing", label: `${t("overview.ciMissing")} (${ciCounts.missing})` },
                { value: "unknown", label: `${t("overview.ciUnknown")} (${ciCounts.unknown})` },
              ]}
            />
          </div>

          <div
            className="inline-flex flex-wrap gap-0.5 rounded-md border p-0.5"
            style={{ background: "var(--bg)", borderColor: "var(--border)" }}
          >
            {filterKeys.map((key) => {
              const active = status === key;
              const label = key === "all" ? t("overview.filterAll") : t(`status.${key}`);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatus(key)}
                  className="rounded px-2.5 py-1 text-[12px] transition-colors"
                  style={{
                    background: active ? "var(--surface-active)" : "transparent",
                    color: active ? "var(--text)" : "var(--text-2)",
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {label} <span className="mono opacity-75">{statusCounts[key] ?? 0}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left">
            <thead>
              <tr
                className="border-b text-[11.5px] font-semibold whitespace-nowrap"
                style={{
                  background: "var(--bg-subtle)",
                  borderColor: "var(--border)",
                  color: "var(--text-3)",
                }}
              >
                <th className="px-4 py-2.5">{t("overview.colProject")}</th>
                <th className="px-4 py-2.5">{t("overview.colPipeline")}</th>
                <th className="px-4 py-2.5">{t("overview.colRef")}</th>
                <th className="px-4 py-2.5">{t("overview.colStages")}</th>
                <th className="px-4 py-2.5">{t("overview.colStatus")}</th>
                <th className="px-4 py-2.5">{t("overview.colUpdated")}</th>
                <th className="px-4 py-2.5">{t("overview.colCiConfig")}</th>
                <th className="px-4 py-2.5 text-right">{t("overview.colAction")}</th>
              </tr>
            </thead>
            <tbody>
              {pagedItems.map((project) => {
                const st = statusStyle(project.status);
                const isPinned = pinnedIds.includes(project.projectId);
                return (
                  <tr
                    key={project.projectId}
                    className="pd-row border-b whitespace-nowrap last:border-b-0"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => togglePin(project.projectId)}
                          aria-label="Pin project"
                          style={{ color: isPinned ? "var(--warn)" : "var(--text-3)" }}
                        >
                          <Star className={`h-3.5 w-3.5 ${isPinned ? "fill-current" : ""}`} />
                        </button>
                        <div className="min-w-0 max-w-[280px]">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <Link
                              href={`/history?projectId=${project.projectId}`}
                              title={project.name}
                              className="mono truncate font-semibold hover:underline"
                            >
                              {project.name}
                            </Link>
                            <a
                              href={project.repoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={t("overview.openRepo")}
                              aria-label={t("overview.openRepo")}
                              className="shrink-0 opacity-60 transition-opacity hover:opacity-100"
                              style={{ color: "var(--text-2)" }}
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                          <div
                            className="truncate text-[12px]"
                            style={{ color: "var(--text-3)" }}
                            title={project.group}
                          >
                            {project.group}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="mono px-4 py-3">
                      {project.pipelineId ? `#${project.pipelineId}` : "—"}
                    </td>
                    <td className="mono px-4 py-3">{project.ref}</td>
                    <td className="px-4 py-3">
                      <StageStepper stages={project.stages} />
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="inline-flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-0.5 text-[12px] font-medium whitespace-nowrap"
                        style={{ background: st.bg, borderColor: st.bd, color: st.ink }}
                      >
                        {project.status === "running" ? (
                          <span className="pd-ping-dot" style={{ color: st.dot }} />
                        ) : (
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ background: st.dot }}
                          />
                        )}
                        {t(`status.${project.status}`)}
                      </span>
                    </td>
                    <td className="mono px-4 py-3" style={{ color: "var(--text-2)" }}>
                      {formatShortTime(project.updatedAt)}
                    </td>
                    <td
                      className="px-4 py-3"
                      style={{
                        color:
                          project.ciConfigStatus === "configured"
                            ? "var(--text-2)"
                            : project.ciConfigStatus === "missing"
                              ? "var(--warn-ink)"
                              : "var(--text-3)",
                      }}
                    >
                      {project.ciConfigStatus === "configured"
                        ? t("overview.ciConfigured")
                        : project.ciConfigStatus === "missing"
                          ? t("overview.ciMissing")
                          : t("overview.ciUnknown")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2.5">
                        {project.pipelineId ? (
                          <Link
                            href={`/detail?projectId=${project.projectId}&pipelineId=${project.pipelineId}`}
                            className="text-[12.5px] font-medium whitespace-nowrap hover:underline"
                            style={{ color: "var(--primary-ink)" }}
                          >
                            {t("overview.viewDetail")} →
                          </Link>
                        ) : (
                          <span style={{ color: "var(--text-3)" }}>—</span>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleHide(project.projectId)}
                          aria-label="Hide project"
                          style={{ color: "var(--text-3)" }}
                        >
                          <EyeOff className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-[12.5px]"
          style={{
            background: "var(--bg-subtle)",
            borderColor: "var(--border)",
            color: "var(--text-3)",
          }}
        >
          <span className="mono">
            {t("overview.paginationSummary", {
              total: displayed.length,
              page: safePage,
              totalPages,
            })}
          </span>
          <div className="flex items-center gap-2">
            <PdSelect
              className="w-28"
              ariaLabel="Page size"
              value={String(pageSize)}
              onChange={(val) => {
                setPageSize(Number(val));
                setPage(1);
              }}
              options={[
                { value: "20", label: t("overview.perPage", { size: 20 }) },
                { value: "50", label: t("overview.perPage", { size: 50 }) },
                { value: "100", label: t("overview.perPage", { size: 100 }) },
              ]}
            />
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="pd-btn h-9 rounded-lg border px-3 text-[12.5px] font-medium disabled:opacity-40"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border-strong)",
                color: "var(--text)",
              }}
            >
              {t("overview.prevPage")}
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="pd-btn h-9 rounded-lg border px-3 text-[12.5px] font-medium disabled:opacity-40"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border-strong)",
                color: "var(--text)",
              }}
            >
              {t("overview.nextPage")}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
