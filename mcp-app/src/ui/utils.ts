export function statusBadgeClass(status: string): string {
  switch (status) {
    case "success":
    case "recovered":
    case "succeeded":
      return "badge badge-success";
    case "failed":
    case "timeout":
      return "badge badge-danger";
    case "manual":
    case "pending":
      return "badge badge-warning";
    case "running":
    case "preparing":
      return "badge badge-info";
    default:
      return "badge";
  }
}

export function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    success: "成功",
    failed: "失败",
    running: "运行中",
    manual: "待审批",
    pending: "排队中",
    canceled: "已取消",
    skipped: "已跳过",
    timeout: "超时",
    recovered: "已恢复",
    succeeded: "执行成功",
  };
  return labels[status] ?? status;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "—";
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}

export function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

export function extractStructured<T>(result: { structuredContent?: Record<string, unknown> } | null | undefined): T | null {
  if (!result || !result.structuredContent) return null;
  return result.structuredContent as unknown as T;
}
