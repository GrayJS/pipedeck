<p align="center">
  <img src="public/logo.svg" alt="PipeDeck Logo" width="72" height="72" />
</p>

<h1 align="center">PipeDeck</h1>

<p align="center">
  <strong>轻量、可自托管的 GitLab 多项目 CI/CD 统一监控面板，专为 GitLab Free 与自建团队打造。</strong>
</p>

<p align="center">
  <a href="https://github.com/GrayJS/pipedeck/releases"><img src="https://img.shields.io/github/v/release/GrayJS/pipedeck?display_name=tag&amp;color=3b82f6" alt="Release Version" /></a>
  <a href="https://grayjs.github.io/pipedeck/"><img src="https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-22c55e" alt="Live Demo" /></a>
  <a href="https://github.com/GrayJS/pipedeck/actions/workflows/ci.yml"><img src="https://github.com/GrayJS/pipedeck/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D24-339933" alt="Node.js >= 24" />
</p>

<p align="center">
  简体中文 | <a href="./README.en.md">English</a> · <a href="https://grayjs.github.io/pipedeck/"><strong>在线体验 Demo ↗</strong></a>
</p>

---

## 在线体验（Live Demo）

无需部署，点击即可直接体验全部 7 个页面与深浅双主题交互：

- **在线 Demo**：[https://grayjs.github.io/pipedeck/](https://grayjs.github.io/pipedeck/)（由 GitHub Pages 托管的静态交互演示版，含示例数据）
- **版本发布**：[GitHub Releases (`v0.2.2`)](https://github.com/GrayJS/pipedeck/releases)

---

## 为什么做 PipeDeck？

GitLab Free 和自建社区版（CE）不提供跨项目的 CI/CD 统一运维看板。团队同时维护 5 到 50+ 个仓库时，排查哪条流水线失败、哪个阶段卡住、哪个手动发布在等待审批，往往要在几十个浏览器标签页之间反复切换。

**PipeDeck** 用单个轻量容器解决这个痛点：

- **团队一次部署，全员共享监控** — 管理员通过 Docker Compose 部署一次并配置只读的 `read_api` Token，全团队即可在一个看板上实时掌握所有 Group 和 Project 的流水线状态。
- **Webhook 实时推送 + 增量轮询兜底** — 结合 GitLab Webhook、后台增量同步和 SSE 实时推送，既保证状态即时刷新，又避免刷爆 GitLab API 限流。
- **零外部数据库依赖** — 基于 Node.js 24 原生内置 `node:sqlite`（WAL 模式 + 版本化 SQL 迁移），无需额外部署 PostgreSQL/Redis，也没有 `node-gyp` 原生编译烦恼。
- **中英文双语 & 双模式工程美学** — 默认简体中文（`zh-CN`）与 **白天模式（Crisp Daylight 三层冷调蓝白风）**，支持一键切换英文（`en`）与 **夜晚模式（Obsidian Precision 极客炭黑风）**，并内置侧边栏组内滑动与全站图标微动效。

---

## 核心功能

| 页面 | 功能说明 |
| --- | --- |
| **总览 (`/`)** | 顶部 4 列 KPI 摘要条 + 跨项目流水线矩阵（支持全部已同步项目，无 50 条截断），包含优先关注卡片、内联阶段进度条、搜索、分组/状态与 **CI 配置状态一键筛选**（已配置 / 缺少仓库内配置 / 未检测）、置顶/隐藏偏好以及 GitLab 仓库直链；点击「同步数据」自动重扫群组发现新仓库。 |
| **历史 (`/history`)** | 支持项目切换与多页翻页的历史流水线查询（分支、状态、触发来源、耗时与提交信息）。 |
| **流水线详情 (`/detail`)** | 紧凑单卡头部 + **左侧阶段作业树 / 右侧全高常驻暗底终端**左右分屏布局（点击任意节点秒切日志，无需上下滚屏；较早流水线若本地无作业记录会自动实时补拉 GitLab Jobs），内置脱敏实时 Job 日志查看器（行号 + ANSI 剥离 + `[MASKED]` 掩码 + 流式 5 MiB 上限），支持二次确认的重试 / 取消 / 手动触发。 |
| **操作台 (`/operations`)** | 安全的流水线触发与操作控制台：支持 **GitLab OAuth 2.0 个人身份鉴权**、`GITLAB_ACTION_TARGETS` 项目/分支/动作白名单控制、确认前二次校验分支最新 Commit SHA、2 分钟一次性预览令牌、幂等执行以及带操作人 `@username` 的完整审计日志（变量值永不落库）。 |
| **指标统计 (`/metrics`)** | 支持项目切换与 **7 / 30 / 90 天**统计窗口（首次基线默认同步近 30 天，切 90 天时按需自动向 GitLab 补拉历史），展示执行量、成功率、平均耗时及状态分布图表。 |
| **通知中心 (`/notifications`)** | 实时检测失败、手动卡点、**同分支恢复成功**与**运行超时**事件，支持本地持久化订阅勾选并与顶部铃铛未读角标实时联动。 |
| **监控配置 (`/monitoring`)** | 管理员配置 GitLab 凭据（AES-256-GCM 静态加密）、混合配置 Group / Project 监控范围并一键测试连通性；同步时自动核验默认分支与自定义 `ci_config_path` 配置文件。 |

---

## 10 秒快速体验（Demo 模式）

无需准备 GitLab Token，直接用内置示例数据体验完整界面。

**环境要求：** Node.js `>= 24.0.0`、`pnpm`（可执行 `corepack enable` 启用）。

```bash
git clone https://github.com/GrayJS/pipedeck.git
cd pipedeck
pnpm install
cp .env.example .env
pnpm dev
```

打开 [http://127.0.0.1:3000](http://127.0.0.1:3000) 即可预览。

> **提示：** `.env.example` 默认开启 `DEMO_MODE=true`，开箱即可体验所有页面。

---

## 接入真实 GitLab 实例

1. 在 GitLab 中创建一个拥有 **`read_api`** 权限的 Personal Access Token 或 Group Access Token。
2. 生成本地主密钥文件（用于静态加密存储在 SQLite 中的凭据）：
   ```bash
   openssl rand -hex 32 > ./config.key
   ```
3. 修改 `.env`：
   ```env
   DEMO_MODE=false
   GITLAB_BASE_URL=https://gitlab.com
   DASHBOARD_CONFIG_KEY_FILE=/absolute/path/to/config.key
   DASHBOARD_ORIGIN=http://127.0.0.1:3000
   GITLAB_JOB_TRACE_ENABLED=true
   ```
4. 构建并以生产模式启动：
   ```bash
   pnpm build
   pnpm start
   ```
5. 访问 `/monitoring`，填入 `read_api` Token，添加要监控的 Group 或 Project（例如 `my-group` 或 `my-org/my-repo`），点击**测试连接**并**保存**。

---

## Docker Compose 部署（推荐团队使用）

```bash
cp .env.example .env
# 编辑 .env：将 DEMO_MODE 设为 false，配置 GITLAB_BASE_URL、DASHBOARD_ORIGIN、
# DASHBOARD_SETTINGS_ADMIN_IDS，并挂载加密密钥文件。
docker compose up -d --build
```

内置 `/healthz`（存活探针）和 `/readyz`（数据库就绪探针），可直接接入反向代理或容器编排健康检查。

---

## 常用环境变量

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `DEMO_MODE` | `false`（`.env.example` 为 `true`） | 开启后使用内置示例数据，不请求真实 GitLab。 |
| `GITLAB_BASE_URL` | `https://gitlab.example.com` | GitLab 实例地址（非本地回环地址强制要求 HTTPS）。 |
| `GITLAB_SECRET_KEY_FILE` | *(未设置)* | 可选：通过文件（如 Docker Secret）注入 `read_api` Token。 |
| `DASHBOARD_CONFIG_KEY_FILE` | *(未设置)* | 用于 AES-256-GCM 加密 UI 输入的凭据与 Webhook 密钥的主密钥文件路径。 |
| `DASHBOARD_ORIGIN` | `http://127.0.0.1:3000` | 对外访问地址（用于 CSRF 与 OAuth 校验）。 |
| `DASHBOARD_SETTINGS_ADMIN_IDS` | *(空)* | 逗号分隔的管理员 ID（GitLab OAuth 或反向代理注入）。部署到非本地公网域名时必须配置。 |
| `GITLAB_OAUTH_CLIENT_ID` / `SECRET` | *(未设置)* | 可选：配置后启用 GitLab OAuth 2.0 个人登录，写操作使用个人 Bearer 令牌执行并记录操作人。 |
| `GITLAB_ACTION_TARGETS` | *(未设置)* | 可选：写操作白名单 JSON 数组（按 `project` / `refs` / `actions` 限制）；设为 `[]` 则禁止所有写操作。 |
| `GITLAB_JOB_TRACE_ENABLED` | `true` | 是否允许从 GitLab 实时拉取并脱敏展示 Job 日志（设为 `false` 可关闭）。 |
| `GITLAB_POLL_SECONDS` | `30` | 后台增量轮询间隔（秒）。 |
| `GITLAB_BASELINE_DAYS` | `30` | 新接入项目首次基线同步的历史天数窗口（1–90）。 |
| `PIPELINE_TIMEOUT_MINUTES` | `60` | 运行中流水线超过该分钟数后触发超时提醒（5–1440）。 |
| `DEFAULT_LOCALE` | `zh-CN` | 默认界面语言（`zh-CN` 或 `en`）。 |
| `LOG_DIR` | `<DATA_DIR>/logs` | 日志文件目录；每日自动轮转并将前一天日志 gzip 压缩为 `.log.gz`。 |
| `LOG_RETENTION_DAYS` | `14` | 压缩日志归档保留天数（1–365），超期自动清理以节省磁盘空间。 |
| `DATA_DIR` | `~/.pipedeck/data`（Docker 内为 `/app/data`） | SQLite 数据库存储目录。 |

完整配置项请参考 [`.env.example`](./.env.example)。

---

## 安全设计

- **只读与写入权限分离** — 公共监控同步仅需 `read_api` 只读令牌；触发、重试、取消等写操作与个人鉴权、二次预览确认令牌和审计日志隔离。
- **凭据静态加密** — 通过 UI 配置的 Token 与 Webhook 密钥使用 AES-256-GCM 加密后存储，永不回显给浏览器，也不输出到日志。
- **日志实时脱敏** — 拉取 Job Trace 时自动剥离 ANSI 控制符，并对常见 Token、私钥、Authorization 头做 `[MASKED]` 掩码处理，且限制最大 5 MiB。
- **公网默认拒绝管理访问** — 部署到非回环公网域名时，若未配置 `DASHBOARD_SETTINGS_ADMIN_IDS`，`/monitoring` 管理接口默认 fail-closed 拒绝访问。
- **出站请求防护** — 访问 GitLab API 强制超时、并发限制、限流退避与 `redirect: "error"`，防止 SSRF 与令牌泄露。

---

## 本地开发命令

```bash
pnpm format:check   # Prettier 格式检查
pnpm lint           # ESLint 检查
pnpm typecheck      # TypeScript 类型检查
pnpm test           # 运行 Vitest 测试套件
pnpm build          # 生产构建
```

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。

---

## 商标声明

PipeDeck 是一个独立的开源项目，与 GitLab Inc. **没有任何关联、背书或赞助关系**。GitLab 是 GitLab Inc. 的注册商标。
