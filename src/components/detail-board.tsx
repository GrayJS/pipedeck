"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  CheckCircle2,
  ExternalLink,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Terminal,
  XCircle,
} from "lucide-react";
import type { PreviewRecord } from "@/lib/services/actions";
import type { PipelineDetailView, PipelineJobItem } from "@/lib/services/dashboard";
import { formatDateTime } from "@/shared/format";

function formatDuration(sec: number | null): string {
  if (sec === null) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function DetailBoard({ detail }: { detail: PipelineDetailView }) {
  const t = useTranslations();
  const router = useRouter();
  const detailVersion = `${detail.status}:${detail.stages
    .map((s) => s.jobs.map((j) => `${j.jobId}:${j.status}`).join(","))
    .join("|")}`;
  const [optimistic, setOptimistic] = useState<{
    version: string;
    status: string;
    stages: PipelineDetailView["stages"];
  } | null>(null);
  const stages = optimistic?.version === detailVersion ? optimistic.stages : detail.stages;
  const pipelineStatus = optimistic?.version === detailVersion ? optimistic.status : detail.status;
  const firstJob = detail.stages[0]?.jobs[0] ?? null;
  const [selectedJob, setSelectedJob] = useState<PipelineJobItem | null>(firstJob);
  const [traceState, setTraceState] = useState<{ jobId: number | null; text: string }>({
    jobId: null,
    text: "",
  });
  const [logFilter, setLogFilter] = useState("");

  // Inline direct action state (preview -> confirm -> execute)
  const [pendingPreview, setPendingPreview] = useState<{
    preview: PreviewRecord;
    label: string;
    jobName?: string;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ ok: boolean; text: string } | null>(null);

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

  useEffect(() => {
    if (!selectedJob) return;
    let active = true;
    fetch(
      `/api/v1/projects/${detail.projectId}/pipelines/${detail.pipelineId}/jobs/${selectedJob.jobId}/trace`,
      { cache: "no-store" },
    )
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setTraceState({
          jobId: selectedJob.jobId,
          text: typeof data.text === "string" ? data.text : (data.message ?? ""),
        });
      })
      .catch(() => {
        if (active) {
          setTraceState({ jobId: selectedJob.jobId, text: "Failed to load job trace." });
        }
      });
    return () => {
      active = false;
    };
  }, [detail.projectId, detail.pipelineId, selectedJob]);

  async function requestInlineAction(
    action: "retry" | "cancel" | "play",
    label: string,
    job?: PipelineJobItem,
  ) {
    setActionBusy(true);
    setActionFeedback(null);
    try {
      const res = await fetch("/api/v1/actions/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          projectId: detail.projectId,
          ref: detail.ref,
          pipelineId: detail.pipelineId,
          jobId: job?.jobId,
          variables: [],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionFeedback({ ok: false, text: data.message ?? "Preview failed" });
        return;
      }
      setPendingPreview({ preview: data as PreviewRecord, label, jobName: job?.name });
    } finally {
      setActionBusy(false);
    }
  }

  async function confirmInlineAction() {
    if (!pendingPreview) return;
    setActionBusy(true);
    try {
      const res = await fetch("/api/v1/actions/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationToken: pendingPreview.preview.token }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionFeedback({ ok: false, text: data.message ?? "Execution failed" });
        return;
      }

      // Optimistically reflect state change on the page until SSE delivers fresh server state
      const act = pendingPreview.preview.action;
      if (act === "play" && pendingPreview.preview.jobId) {
        const targetJobId = pendingPreview.preview.jobId;
        setOptimistic({
          version: detailVersion,
          status: "running",
          stages: stages.map((st) => ({
            ...st,
            jobs: st.jobs.map((j) =>
              j.jobId === targetJobId ? { ...j, status: "running", canPlay: false } : j,
            ),
          })),
        });
      } else if (act === "cancel") {
        setOptimistic({ version: detailVersion, status: "canceled", stages });
      } else if (act === "retry") {
        setOptimistic({ version: detailVersion, status: "running", stages });
      }

      setActionFeedback({
        ok: true,
        text: `${t("detail.actionSubmitted")}: ${pendingPreview.label}${pendingPreview.jobName ? ` (${pendingPreview.jobName})` : ""}`,
      });
      setPendingPreview(null);
    } finally {
      setActionBusy(false);
    }
  }

  const traceLoading = Boolean(selectedJob && traceState.jobId !== selectedJob.jobId);
  const filteredLines = traceState.text
    .split("\n")
    .filter((line) => !logFilter.trim() || line.toLowerCase().includes(logFilter.toLowerCase()));

  const canCancel = ["running", "pending", "manual", "created"].includes(pipelineStatus);
  const canRetry = ["failed", "canceled", "manual"].includes(pipelineStatus);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2 text-[12.5px]" style={{ color: "var(--text-3)" }}>
        <Link href="/">{t("nav.overview")}</Link>
        <span>/</span>
        <Link href={`/history?projectId=${detail.projectId}`} className="mono hover:underline">
          {detail.projectPath}
        </Link>
        <span>/</span>
        <strong className="mono" style={{ color: "var(--text)" }}>
          #{detail.pipelineId}
        </strong>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="mono text-2xl font-bold tracking-tight">
              {t("detail.title")} #{detail.pipelineId}
            </h1>
            <span
              className="inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 text-[12px] font-medium"
              style={
                pipelineStatus === "running"
                  ? {
                      background: "var(--run-soft)",
                      borderColor: "var(--run-bd)",
                      color: "var(--run-ink)",
                    }
                  : pipelineStatus === "canceled"
                    ? {
                        background: "var(--neutral-soft)",
                        borderColor: "var(--neutral-bd)",
                        color: "var(--text-2)",
                      }
                    : {
                        background: "var(--warn-soft)",
                        borderColor: "var(--warn-bd)",
                        color: "var(--warn-ink)",
                      }
              }
            >
              {pipelineStatus === "running" && (
                <span className="pd-ping-dot" style={{ color: "var(--run)" }} />
              )}
              {t(`status.${pipelineStatus}`)}
            </span>
          </div>
          <p className="mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
            {detail.commitTitle || detail.sha}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={detail.pipelineUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pd-btn inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium"
            style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {t("detail.openInGitLab")}
          </a>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="pd-btn inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium"
            style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("detail.refresh")}
          </button>
          <button
            type="button"
            disabled={!canRetry || actionBusy}
            onClick={() => requestInlineAction("retry", t("detail.retry"))}
            className="pd-btn inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium disabled:opacity-45"
            style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t("detail.retry")}
          </button>
          <button
            type="button"
            disabled={!canCancel || actionBusy}
            onClick={() => requestInlineAction("cancel", t("detail.cancel"))}
            className="pd-btn inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium disabled:opacity-45"
            style={{
              background: "var(--surface)",
              borderColor: canCancel ? "var(--err-bd)" : "var(--border-strong)",
              color: canCancel ? "var(--err-ink)" : "var(--text)",
            }}
          >
            <XCircle className="h-3.5 w-3.5" />
            {t("detail.cancel")}
          </button>
        </div>
      </header>

      {/* Inline Action Confirmation Banner */}
      {pendingPreview && (
        <div
          className="pd-enter flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3"
          style={{
            background: "var(--warn-soft)",
            borderColor: "var(--warn-bd)",
            color: "var(--warn-ink)",
          }}
        >
          <div className="text-[13px]">
            <strong>{t("detail.confirmInlineTitle")}：</strong>
            <span className="mono font-semibold">
              {pendingPreview.label}
              {pendingPreview.jobName ? ` · ${pendingPreview.jobName}` : ""}
            </span>
            <span className="mono ml-2 opacity-85">
              ({detail.projectPath} · {detail.ref} · {detail.sha.slice(0, 7)})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPendingPreview(null)}
              className="pd-btn h-8 rounded-md border px-3 text-[12.5px] font-medium"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border-strong)",
                color: "var(--text)",
              }}
            >
              {t("detail.confirmInlineCancel")}
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={confirmInlineAction}
              className="pd-btn h-8 rounded-md px-3.5 text-[12.5px] font-medium text-white disabled:opacity-50"
              style={{ background: "var(--primary)" }}
            >
              {t("detail.confirmInlineSubmit")}
            </button>
          </div>
        </div>
      )}

      {actionFeedback && (
        <div
          className="pd-enter flex items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-[13px]"
          style={{
            background: actionFeedback.ok ? "var(--ok-soft)" : "var(--err-soft)",
            borderColor: actionFeedback.ok ? "var(--ok-bd)" : "var(--err-bd)",
            color: actionFeedback.ok ? "var(--ok-ink)" : "var(--err-ink)",
          }}
        >
          <span className="inline-flex items-center gap-2">
            {actionFeedback.ok ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <XCircle className="h-4 w-4" />
            )}
            {actionFeedback.text}
          </span>
          <Link href="/operations" className="text-[12px] font-medium underline">
            {t("operations.auditTitle")} →
          </Link>
        </div>
      )}

      <dl
        className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border lg:grid-cols-5"
        style={{ background: "var(--border)", borderColor: "var(--border)" }}
      >
        <div className="min-w-0 overflow-hidden p-3.5" style={{ background: "var(--surface)" }}>
          <dt className="text-[11.5px]" style={{ color: "var(--text-3)" }}>
            {t("detail.metaProject")}
          </dt>
          <dd className="mono mt-1 text-[13px] font-semibold">
            <a
              href={detail.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={detail.projectPath}
              className="inline-flex max-w-full items-center gap-1 hover:underline"
              style={{ color: "var(--primary-ink)" }}
            >
              <span className="truncate">{detail.projectPath}</span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          </dd>
        </div>
        <div className="min-w-0 overflow-hidden p-3.5" style={{ background: "var(--surface)" }}>
          <dt className="text-[11.5px]" style={{ color: "var(--text-3)" }}>
            {t("detail.metaBranch")}
          </dt>
          <dd className="mono mt-1 flex items-center gap-1.5 text-[13px] font-semibold">
            <span className="truncate" title={detail.ref}>
              {detail.ref}
            </span>
            {detail.refProtected && (
              <span
                className="inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-sans text-[11px] whitespace-nowrap"
                style={{
                  background: "var(--warn-soft)",
                  borderColor: "var(--warn-bd)",
                  color: "var(--warn-ink)",
                }}
              >
                <Lock className="h-2.5 w-2.5" />
                {t("detail.metaProtected")}
              </span>
            )}
          </dd>
        </div>
        <div className="p-3.5" style={{ background: "var(--surface)" }}>
          <dt className="text-[11.5px]" style={{ color: "var(--text-3)" }}>
            {t("detail.metaSha")}
          </dt>
          <dd className="mono mt-1 text-[13px] font-semibold">
            <a
              href={detail.commitUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:underline"
              style={{ color: "var(--primary-ink)" }}
            >
              <span>{detail.sha.slice(0, 7)}</span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          </dd>
        </div>
        <div className="p-3.5" style={{ background: "var(--surface)" }}>
          <dt className="text-[11.5px]" style={{ color: "var(--text-3)" }}>
            {t("detail.metaCreated")}
          </dt>
          <dd className="mono mt-1 text-[13px] font-semibold">
            {formatDateTime(detail.createdAt)}
          </dd>
        </div>
        <div className="p-3.5" style={{ background: "var(--surface)" }}>
          <dt className="text-[11.5px]" style={{ color: "var(--text-3)" }}>
            {t("detail.metaDuration")}
          </dt>
          <dd className="mono mt-1 text-[13px] font-semibold">
            {formatDuration(detail.durationSeconds)}
          </dd>
        </div>
      </dl>

      {/* Stage DAG Board */}
      <section
        className="overflow-hidden rounded-xl border"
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
          <h2 className="text-[15px] font-semibold">{t("detail.stagesTitle")}</h2>
          <span className="text-[12px]" style={{ color: "var(--text-3)" }}>
            {t("detail.stagesHint")}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-3">
          {stages.map((stage, stageIdx) => (
            <div key={stage.name} className="relative flex flex-col gap-3">
              <div
                className="mono flex items-center justify-between border-b pb-2 text-[12px] font-bold uppercase"
                style={{ borderColor: "var(--border)", color: "var(--text-2)" }}
              >
                <span>
                  0{stageIdx + 1} · {stage.name}
                </span>
                <span>{stage.jobs.length} jobs</span>
              </div>

              {stage.jobs.map((job) => {
                const isSelected = selectedJob?.jobId === job.jobId;
                const isDenied = Boolean(job.denialReason);
                return (
                  <article
                    key={job.jobId}
                    onClick={() => setSelectedJob(job)}
                    className="pd-card flex cursor-pointer flex-col gap-2.5 rounded-lg border p-3.5"
                    style={{
                      background: isDenied ? "var(--err-soft)" : "var(--bg-subtle)",
                      borderColor: isSelected
                        ? "var(--primary)"
                        : isDenied
                          ? "var(--err-bd)"
                          : "var(--border)",
                      boxShadow: isSelected ? "0 0 0 1px var(--primary-bd)" : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="mono text-[13px]">{job.name}</strong>
                      <span
                        className="inline-flex items-center gap-1.5 text-[11.5px] font-medium"
                        style={{
                          color:
                            job.status === "running"
                              ? "var(--run-ink)"
                              : job.status === "success"
                                ? "var(--ok-ink)"
                                : job.status === "failed"
                                  ? "var(--err-ink)"
                                  : job.status === "manual"
                                    ? "var(--warn-ink)"
                                    : "var(--text-2)",
                        }}
                      >
                        {job.status === "running" ? (
                          <span className="pd-ping-dot" style={{ color: "var(--run)" }} />
                        ) : (
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{
                              background:
                                job.status === "success"
                                  ? "var(--ok)"
                                  : job.status === "failed"
                                    ? "var(--err)"
                                    : job.status === "manual"
                                      ? "var(--warn)"
                                      : "var(--text-3)",
                            }}
                          />
                        )}
                        {t(`status.${job.status}`)}
                      </span>
                    </div>
                    <div className="mono text-[12px]" style={{ color: "var(--text-3)" }}>
                      {job.environmentName
                        ? `${t("detail.targetEnv")}: ${job.environmentName}`
                        : formatDuration(job.durationSeconds)}
                    </div>
                    {job.denialReason && (
                      <div
                        className="rounded border px-2.5 py-1.5 text-[12px]"
                        style={{
                          background: "var(--surface)",
                          borderColor: "var(--err-bd)",
                          color: "var(--err-ink)",
                        }}
                      >
                        {job.denialReason}
                      </div>
                    )}
                    {job.status === "manual" ? (
                      <button
                        type="button"
                        disabled={!job.canPlay || actionBusy}
                        onClick={(e) => {
                          e.stopPropagation();
                          requestInlineAction("play", t("detail.playManual"), job);
                        }}
                        className="pd-btn inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md text-[12px] font-medium text-white disabled:opacity-40"
                        style={{
                          background: job.canPlay ? "var(--primary)" : "var(--border-strong)",
                        }}
                      >
                        <Play className="h-3 w-3" />
                        {t("detail.playManual")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="pd-btn inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border text-[12px] font-medium"
                        style={{
                          background: "var(--surface)",
                          borderColor: "var(--border-strong)",
                        }}
                      >
                        <Terminal className="h-3 w-3" />
                        {t("detail.viewLog")}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          ))}
        </div>
      </section>

      {/* Inline Sanitized Job Trace Console — Permanently Obsidian Dark in Both Modes */}
      <section
        className="overflow-hidden rounded-xl border"
        style={{
          background: "var(--terminal-bg)",
          borderColor: "var(--border-strong)",
          color: "#d4e1ee",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 text-[12px]"
          style={{ background: "var(--terminal-bar)", borderColor: "var(--terminal-bd)" }}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <strong className="mono text-white">
                {selectedJob ? `${selectedJob.name} · Job Trace` : "Job Trace"}
              </strong>
            </span>
            <span
              className="mono rounded-full border px-2 py-0.5 text-[10.5px]"
              style={{
                background: "rgba(245, 158, 11, 0.12)",
                borderColor: "rgba(245, 158, 11, 0.3)",
                color: "#fcd34d",
              }}
            >
              ANSI Stripped · [MASKED]
            </span>
            <span style={{ color: "#94a3b8" }}>{t("detail.logSubtitle")}</span>
          </div>
          <input
            type="search"
            value={logFilter}
            onChange={(e) => setLogFilter(e.target.value)}
            placeholder={t("detail.logSearchPlaceholder")}
            className="h-7 w-48 rounded border px-2.5 text-[12px] text-white outline-none focus:border-blue-500"
            style={{ background: "var(--terminal-bg)", borderColor: "rgba(255,255,255,0.16)" }}
          />
        </div>
        <pre className="mono m-0 max-h-96 overflow-auto p-4 text-[12px] leading-relaxed">
          {traceLoading
            ? t("detail.logLoading")
            : filteredLines.map((line, i) => (
                <div key={i} className="flex gap-3 hover:bg-white/[0.03]">
                  <span
                    className="w-8 shrink-0 text-right select-none"
                    style={{ color: "#475569" }}
                  >
                    {String(i + 1).padStart(3, "0")}
                  </span>
                  <span className="min-w-0 flex-1 break-all whitespace-pre-wrap">
                    {line.split("[MASKED]").map((part, pIdx, arr) => (
                      <span key={pIdx}>
                        {part}
                        {pIdx < arr.length - 1 && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-medium text-amber-300">
                            [MASKED]
                          </span>
                        )}
                      </span>
                    ))}
                  </span>
                </div>
              ))}
        </pre>
      </section>
    </div>
  );
}
