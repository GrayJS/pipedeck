<p align="center">
  <img src="public/logo.svg" alt="PipeDeck Logo" width="72" height="72" />
</p>

<h1 align="center">PipeDeck</h1>

<p align="center">
  <strong>Lightweight, self-hosted multi-project CI/CD dashboard for GitLab Free &amp; Self-Managed teams.</strong>
</p>

<p align="center">
  <a href="https://github.com/GrayJS/pipedeck/releases"><img src="https://img.shields.io/github/v/release/GrayJS/pipedeck?display_name=tag&amp;color=3b82f6" alt="Release Version" /></a>
  <a href="https://grayjs.github.io/pipedeck/"><img src="https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-22c55e" alt="Live Demo" /></a>
  <a href="https://github.com/GrayJS/pipedeck/actions/workflows/ci.yml"><img src="https://github.com/GrayJS/pipedeck/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D24-339933" alt="Node.js >= 24" />
</p>

<p align="center">
  <a href="./README.md">简体中文</a> | English · <a href="https://grayjs.github.io/pipedeck/"><strong>Try Live Demo ↗</strong></a>
</p>

---

## Live Demo

Explore all 7 views and the dual Dark/Light themes right in your browser — no installation required:

- **Online Demo**: [https://grayjs.github.io/pipedeck/](https://grayjs.github.io/pipedeck/) (interactive static demo hosted on GitHub Pages with sample data)
- **Releases**: [GitHub Releases (`v0.2.2`)](https://github.com/GrayJS/pipedeck/releases)

---

## Why PipeDeck?

GitLab Free and Self-Managed CE do not include a unified cross-project CI/CD Operations Dashboard. Teams managing 5 to 50+ repositories end up switching between dozens of browser tabs just to see which pipelines failed, which stages are stuck, or which manual deployments are waiting for approval.

**PipeDeck** solves this with a single, lightweight container:

- **Deploy once for the whole team** — An admin deploys PipeDeck via Docker Compose and connects a single read-only GitLab `read_api` token for shared team-wide visibility across groups and projects.
- **Built for real-world ops** — Combines GitLab Webhooks (instant updates) with incremental background polling and Server-Sent Events (SSE) so the dashboard stays live without hammering your GitLab instance.
- **Zero native DB dependencies** — Powered by Node.js 24's built-in `node:sqlite` (WAL mode + versioned SQL migrations). No external Postgres/Redis required, no `node-gyp` build headaches.
- **Bilingual & Dual-Mode Engineering Aesthetic** — Defaults to Simplified Chinese (`zh-CN`) and **Day Mode (Crisp Daylight cool 3-tier blue-white)**, with one-click switching to English (`en`) and **Night Mode (Obsidian Precision)**, complete with group-aware sidebar transitions and global icon micro-animations.

---

## Features

| View | What it does |
| --- | --- |
| **Overview (`/`)** | 4-column KPI summary strip + full cross-project pipeline matrix (loads all synced projects with no 50-item cap), Priority Attention cards, inline stage steppers, search, group/status & **one-click CI config status filters** (`Configured` / `Missing CI config` / `Unknown`), pin/hide preferences, and direct GitLab links. Manual sync automatically re-discovers new repos in monitored groups/subgroups. |
| **History (`/history`)** | Project-switchable, paginated pipeline history (branch, status, trigger source, duration, commit metadata). |
| **Pipeline Detail (`/detail`)** | Compact single-card header + **left Stage/Job tree & right full-height obsidian terminal** split workspace for zero-scroll job log switching (automatically fetches live jobs from GitLab on demand for older pipelines), inline sanitized Job Trace viewer (line numbers, ANSI stripped, `[MASKED]` secrets, streaming 5 MiB cap), and 2-step preview & confirm controls for retry / cancel / manual play. |
| **Operations (`/operations`)** | Safe pipeline action console with **GitLab OAuth 2.0 per-user identity**, `GITLAB_ACTION_TARGETS` project/branch/action allowlist, live branch Commit SHA re-check on confirm, 2-minute one-time preview tokens, idempotent execution, and `@username`-attributed audit log (variable values are never persisted). |
| **Metrics (`/metrics`)** | Project-switchable **7 / 30 / 90-day** execution metrics (30-day baseline sync + automatic on-demand 90-day GitLab backfill), showing run volume, success rate, average duration, and status breakdown charts. |
| **Notifications (`/notifications`)** | Real-time detection of failures, manual gates, **same-branch recoveries**, and **running timeouts**, with persisted subscription checkboxes synced with the topbar unread bell popover. |
| **Monitoring (`/monitoring`)** | Admin console for AES-256-GCM encrypted GitLab credentials, mixed group/project monitoring targets, connectivity tests, and real default-branch + custom `ci_config_path` file verification. |

---

## 10-Second Quickstart (Demo Mode)

Try PipeDeck locally with realistic sample data — no GitLab token required.

**Prerequisites:** Node.js `>= 24.0.0` and `pnpm` (`corepack enable`).

```bash
git clone https://github.com/GrayJS/pipedeck.git
cd pipedeck
pnpm install
cp .env.example .env
pnpm dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

> **Note:** `.env.example` sets `DEMO_MODE=true` by default so you can explore every page immediately.

---

## Connecting Your GitLab Instance

1. Create a GitLab Personal Access Token or Group Access Token with **`read_api`** scope.
2. Generate a local encryption key file for storing credentials at rest:
   ```bash
   openssl rand -hex 32 > ./config.key
   ```
3. Update `.env`:
   ```env
   DEMO_MODE=false
   GITLAB_BASE_URL=https://gitlab.com
   DASHBOARD_CONFIG_KEY_FILE=/absolute/path/to/config.key
   DASHBOARD_ORIGIN=http://127.0.0.1:3000
   GITLAB_JOB_TRACE_ENABLED=true
   ```
4. Build and start in production mode:
   ```bash
   pnpm build
   pnpm start
   ```
5. Open `/monitoring`, enter your `read_api` token, add your GitLab groups or projects (e.g. `my-group` or `my-org/my-repo`), click **Test Connection**, and **Save**.

---

## Docker Compose Deployment (Recommended for Teams)

```bash
cp .env.example .env
# Edit .env: set DEMO_MODE=false, GITLAB_BASE_URL, DASHBOARD_ORIGIN,
# DASHBOARD_SETTINGS_ADMIN_IDS, and mount your encryption key file.
docker compose up -d --build
```

Health endpoints are available at `/healthz` (liveness) and `/readyz` (DB readiness) for container orchestrators and reverse proxies.

---

## Key Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `DEMO_MODE` | `false` (`true` in `.env.example`) | Run with built-in sample data instead of calling GitLab. |
| `GITLAB_BASE_URL` | `https://gitlab.example.com` | Base URL of your GitLab instance (HTTPS required outside loopback). |
| `GITLAB_SECRET_KEY_FILE` | *(unset)* | Optional file path (e.g. Docker Secret) containing the `read_api` token. |
| `DASHBOARD_CONFIG_KEY_FILE` | *(unset)* | File path for the AES-256-GCM master key used to encrypt UI-entered secrets. |
| `DASHBOARD_ORIGIN` | `http://127.0.0.1:3000` | Public origin serving PipeDeck (used for CSRF & OAuth verification). |
| `DASHBOARD_SETTINGS_ADMIN_IDS` | *(empty)* | Comma-separated admin user IDs (GitLab OAuth or reverse-proxy header). Required on non-loopback production domains. |
| `GITLAB_OAUTH_CLIENT_ID` / `SECRET` | *(unset)* | Optional: enables GitLab OAuth 2.0 sign-in so write actions run with each user's personal Bearer token and record `@username`. |
| `GITLAB_ACTION_TARGETS` | *(unset)* | Optional JSON allowlist of `{ project, refs?, actions? }` rules; set to `[]` to disable all write actions (strict read-only mode). |
| `GITLAB_JOB_TRACE_ENABLED` | `true` | Enable live, sanitized Job Trace fetching from GitLab (set to `false` to disable). |
| `GITLAB_POLL_SECONDS` | `30` | Background incremental sync interval in seconds. |
| `GITLAB_BASELINE_DAYS` | `30` | Initial baseline sync history window in days for newly added projects (1–90). |
| `PIPELINE_TIMEOUT_MINUTES` | `60` | Threshold in minutes before a running pipeline triggers a timeout notification (5–1440). |
| `DEFAULT_LOCALE` | `zh-CN` | Default UI language (`zh-CN` or `en`). |
| `LOG_DIR` | `<DATA_DIR>/logs` | Log file directory; automatically rotates daily and gzip-compresses previous-day logs into `.log.gz`. |
| `LOG_RETENTION_DAYS` | `14` | Number of days to retain compressed `.log.gz` archives (1–365) before automatic pruning. |
| `DATA_DIR` | `~/.pipedeck/data` (`/app/data` in Docker) | Directory for SQLite database storage. |

See [`.env.example`](./.env.example) for the complete list of options.

---

## Security Design

- **Read-only monitoring token** — Shared dashboard sync only requires `read_api`. Pipeline write actions are isolated behind per-user authentication, 2-step preview/confirm tokens, and an audit trail.
- **Encrypted at rest** — Tokens and webhook secrets entered in the UI are encrypted with AES-256-GCM before being written to SQLite and are never returned to the browser or logged.
- **Sanitized job traces** — ANSI escape codes are stripped and common credential patterns (tokens, private keys, auth headers) are masked as `[MASKED]` with a 5 MiB cap.
- **Fail-closed admin access** — On non-loopback production origins, `/monitoring` rejects requests unless `DASHBOARD_SETTINGS_ADMIN_IDS` is explicitly configured and matched.
- **Strict outbound requests** — GitLab API requests enforce timeouts, concurrency limits, rate-limit backoff, and `redirect: "error"` to prevent SSRF / token leakage.

---

## Development

```bash
pnpm format:check   # Prettier formatting check
pnpm lint           # ESLint
pnpm typecheck      # TypeScript strict check
pnpm test           # Vitest suite
pnpm build          # Production Next.js build
```

---

## License

MIT License — see [LICENSE](./LICENSE).

---

## Trademark Disclaimer

PipeDeck is an independent open-source project and is **not** affiliated with, endorsed by, or sponsored by GitLab Inc. GitLab is a registered trademark of GitLab Inc.
