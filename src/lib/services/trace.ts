export const MAX_TRACE_BYTES = 5 * 1024 * 1024; // 5 MiB

// Strip ANSI CSI/OSC escape sequences and unsafe control characters while keeping \n and \t
const ANSI_REGEX = /\u001B(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001B]*(?:\u0007|\u001B\\)|[@-Z\\-_])/g;
const UNSAFE_CTRL_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const SECRET_PATTERNS: Array<{ regex: RegExp; replacement: string }> = [
  { regex: /glpat-[A-Za-z0-9_-]{12,}/g, replacement: "[MASKED]" },
  { regex: /glcbt-[A-Za-z0-9_-]{12,}/g, replacement: "[MASKED]" },
  { regex: /(Bearer\s+)[A-Za-z0-9._~+/-]{12,}=*/gi, replacement: "$1[MASKED]" },
  { regex: /(PRIVATE-TOKEN\s*[:=]\s*)\S+/gi, replacement: "$1[MASKED]" },
  {
    regex: /\b([A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API_KEY|PRIVATE_KEY)\s*=\s*)([^\s'"]+)/gi,
    replacement: "$1[MASKED]",
  },
];

export function sanitizeJobTrace(raw: string): {
  text: string;
  byteLength: number;
  truncated: boolean;
} {
  const byteLength = Buffer.byteLength(raw, "utf8");
  const truncated = byteLength > MAX_TRACE_BYTES;
  const sliced = truncated
    ? Buffer.from(raw, "utf8").subarray(0, MAX_TRACE_BYTES).toString("utf8")
    : raw;

  let clean = sliced.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  clean = clean.replace(ANSI_REGEX, "").replace(UNSAFE_CTRL_REGEX, "");

  for (const { regex, replacement } of SECRET_PATTERNS) {
    clean = clean.replace(regex, replacement);
  }

  return { text: clean, byteLength, truncated };
}

export const DEMO_JOB_TRACES: Record<number, string> = {
  901: [
    "14:18:38 Running with gitlab-runner 17.6.0 on runner-14 (docker)",
    "14:18:42 $ pnpm install --frozen-lockfile",
    "14:19:15 $ pnpm build",
    "14:19:54 Using registry token glpat-AbCdEfGhIjKlMnOpQrSt for container push",
    "14:20:09 ✓ Artifact dist/ uploaded (14.2 MB) · Job succeeded in 1m 32s",
  ].join("\n"),
  902: [
    "14:20:14 Running with gitlab-runner 17.6.0 on runner-08 (docker)",
    "14:20:18 $ pnpm test",
    "14:20:51 Test Files  14 passed (14)",
    "14:20:51      Tests  142 passed (142)",
    "14:21:02 ✓ Job succeeded in 48s",
  ].join("\n"),
};
