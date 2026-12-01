import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import { resolveActiveSecretKey } from "@/lib/services/monitoring";
import { DEMO_JOB_TRACES, MAX_TRACE_BYTES, sanitizeJobTrace } from "@/lib/services/trace";
import { API_ERROR_CODES } from "@/shared/errors";

export const dynamic = "force-dynamic";

async function readStreamCapped(
  res: Response,
  maxBytes: number,
): Promise<{ text: string; exceeded: boolean }> {
  if (!res.body) {
    return { text: "", exceeded: false };
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { text: "", exceeded: true };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return { text: Buffer.concat(chunks).toString("utf8"), exceeded: false };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; pipelineId: string; jobId: string }> },
): Promise<NextResponse> {
  const config = getConfig();
  const { projectId, pipelineId, jobId } = await context.params;
  const pid = Number.parseInt(projectId, 10);
  const plId = Number.parseInt(pipelineId, 10);
  const jid = Number.parseInt(jobId, 10);

  if (!Number.isFinite(pid) || !Number.isFinite(plId) || !Number.isFinite(jid)) {
    return NextResponse.json(
      { code: API_ERROR_CODES.VALIDATION_FAILED, message: "Invalid job trace parameters" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (config.DEMO_MODE) {
    const raw = DEMO_JOB_TRACES[jid] ?? "No log output available for this job yet.";
    const sanitized = sanitizeJobTrace(raw);
    return NextResponse.json(sanitized, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (!config.GITLAB_JOB_TRACE_ENABLED) {
    return NextResponse.json(
      {
        code: API_ERROR_CODES.TRACE_DISABLED,
        message: "In-app job trace viewing is disabled by GITLAB_JOB_TRACE_ENABLED=false",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Verify project & job belong to active monitoring scope
  const db = getDb();
  const instanceId = new URL(config.GITLAB_BASE_URL).origin;
  const validJob = db
    .prepare(
      `SELECT j.job_id FROM jobs j
       INNER JOIN projects p
         ON p.instance_id = j.instance_id AND p.project_id = j.project_id AND p.access_status = 'active'
       WHERE j.instance_id = ? AND j.project_id = ? AND j.pipeline_id = ? AND j.job_id = ?`,
    )
    .get(instanceId, pid, plId, jid) as { job_id: number } | undefined;

  if (!validJob) {
    return NextResponse.json(
      { code: API_ERROR_CODES.NOT_FOUND, message: "Job not found in active scope" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const token = resolveActiveSecretKey();
  if (!token) {
    return NextResponse.json(
      { code: API_ERROR_CODES.UNAUTHORIZED, message: "GitLab read token not configured" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const base = config.GITLAB_BASE_URL.replace(/\/+$/, "");
    const res = await fetch(`${base}/api/v4/projects/${pid}/jobs/${jid}/trace`, {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: { "PRIVATE-TOKEN": token },
    });

    if (res.status === 429) {
      return NextResponse.json(
        { code: API_ERROR_CODES.RATE_LIMITED, message: "GitLab rate limit exceeded" },
        { status: 429, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (!res.ok) {
      return NextResponse.json(
        { code: API_ERROR_CODES.NOT_FOUND, message: `GitLab returned HTTP ${res.status}` },
        { status: res.status === 404 ? 404 : 502, headers: { "Cache-Control": "no-store" } },
      );
    }

    const contentLength = Number.parseInt(res.headers.get("content-length") ?? "0", 10);
    if (contentLength > MAX_TRACE_BYTES) {
      return NextResponse.json(
        { code: API_ERROR_CODES.TRACE_TOO_LARGE, message: "Job trace exceeds 5 MiB limit" },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }

    const { text: raw, exceeded } = await readStreamCapped(res, MAX_TRACE_BYTES);
    if (exceeded) {
      return NextResponse.json(
        { code: API_ERROR_CODES.TRACE_TOO_LARGE, message: "Job trace exceeds 5 MiB limit" },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }
    const sanitized = sanitizeJobTrace(raw);
    return NextResponse.json(sanitized, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      {
        code: API_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: "Failed to fetch job trace from GitLab",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
