<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

---

# PipeDeck (`gitlab-cicd-dashboard`) — Agent 开发指南

PipeDeck 是一个轻量、可自托管的 GitLab 多项目 CI/CD 统一监控面板（面向 GitLab Free / 自建团队）。

## 1. 技术栈与运行环境

- **运行时与包管理器**：Node.js `>= 24.0.0`、`pnpm`（`pnpm@12.4.2`，禁止混用 `npm`/`yarn`）
- **主应用**：Next.js 16（App Router，`output: "standalone"`）、React 19、TypeScript 6、Tailwind CSS v4、`lucide-react`、`recharts`、`zod` v4
- **国际化**：`next-intl`（无 URL 语言前缀，词条位于 `messages/zh-CN.json` 与 `messages/en.json`）
- **数据存储**：Node.js 24 原生内置 `node:sqlite`（WAL 模式 + `src/lib/db/migrations.ts` 版本化手写 SQL 迁移，**不引入外部数据库或原生 C++ 依赖**）
- **日志**：`pino` + `src/lib/log-rotator.ts`（按天轮转 + gzip 压缩归档）
- **测试**：`vitest`（`tests/*.test.ts`）
- **静态 Demo**：`demo/` 目录由 Vite 独立打包至 `demo-dist/`，部署到 GitHub Pages
- **配套 MCP App**：`mcp-app/` 为独立子项目（有自己的 `package.json`，构建/测试用 `pnpm --dir mcp-app run <script>`）

## 2. 常用命令

```bash
pnpm install --frozen-lockfile   # 安装依赖
pnpm dev                         # 启动开发服务（Turbopack，默认 http://127.0.0.1:3000）
pnpm format:check                # 检查 Prettier 格式（src / messages / tests）
pnpm format                      # 自动格式化
pnpm lint                        # ESLint 检查
pnpm typecheck                   # TypeScript 类型检查（tsc --noEmit）
pnpm test                        # 运行 Vitest 全部测试
pnpm build                       # 生产构建（next build）
pnpm build:demo                  # 构建静态 GitHub Pages Demo（demo-dist/）
```

> 修改代码后、提交前，至少确保 `pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build` 全部通过（与 `.github/workflows/ci.yml` 保持一致）。涉及前端组件、词条或 `demo/` 时，额外运行 `pnpm build:demo`。

## 3. 目录地图

- `src/app/`：7 个页面路由（`/`、`/history`、`/detail`、`/operations`、`/metrics`、`/notifications`、`/monitoring`）、同源 API（`src/app/api/v1/`）与健康检查（`/healthz`、`/readyz`）
- `src/components/`：页面级交互面板组件（`overview-board.tsx`、`detail-board.tsx`、`operations-board.tsx`、`metrics-charts.tsx`、`notifications-board.tsx`、`monitoring-panel.tsx` 等）与 `src/components/ui/` 基础原语
- `src/lib/db/`：`node:sqlite` 连接管理与版本化迁移（`migrations.ts`）
- `src/lib/gitlab/`：GitLab REST API 客户端（超时、并发限制、限流退避、`redirect: "error"`）
- `src/lib/auth/`：管理员鉴权（`admin.ts`）与 GitLab OAuth 2.0 PKCE（`oauth.ts`）
- `src/lib/services/`：核心业务逻辑（`dashboard`、`sync`、`scheduler`、`webhook`、`actions`、`metrics`、`notifications`、`monitoring`、`trace`）
- `src/lib/realtime/`：SSE 实时事件推送（`events.ts`）
- `src/lib/config.ts` & `crypto.ts`：环境变量校验与 AES-256-GCM 凭据加密
- `src/shared/`：跨模块共享错误码（`errors.ts`）与格式化工具（`format.ts`）
- `src/instrumentation.ts`：进程启动初始化（配置校验、SQLite 迁移、后台调度器单例与优雅退出）
- `messages/`：`zh-CN.json`（默认）与 `en.json`
- `demo/`：静态演示版入口、Next.js shims 与示例数据（`demo/demo-api.ts`）
- `tests/`：单元测试与集成测试
- `mcp-app/`：配套 PipeDeck MCP App（独立依赖与构建）
- `private-docs/`：本地私有设计与开发文档（已加入 `.gitignore`，若本地存在可按需查阅，但不要在公开提交中硬依赖它）

## 4. 核心开发规范与安全红线

1. **数据库迁移只能追加，禁止改旧版本**：修改表结构时必须在 `src/lib/db/migrations.ts` 的 `MIGRATIONS` 数组中追加新的递增 `version`，禁止直接修改已发布的旧迁移 SQL。
2. **只读与写入权限严格分离**：
   - 监控同步只使用 `read_api` 令牌；
   - 触发/重试/取消/手动作业等写操作必须走「预览生成一次性确认令牌（2 分钟有效）+ 二次校验 Commit SHA / 状态 + 审计日志」流程，且变量值永不落库、不进日志。
3. **凭据与日志脱敏**：
   - Token / Webhook 密钥必须经 `src/lib/crypto.ts`（AES-256-GCM）加密存储，永不回显给前端或写入日志；
   - Job Trace 拉取必须保留 ANSI 剥离、敏感信息 `[MASKED]` 脱敏与 5 MiB 上限。
4. **出站请求与管理端防护**：
   - 请求 GitLab 统一走 `src/lib/gitlab/client.ts`，保留超时、限流退避与 `redirect: "error"`，防止 SSRF 与令牌泄露；
   - 非回环公网部署且未配置 `DASHBOARD_SETTINGS_ADMIN_IDS` 时，`/monitoring` 管理接口保持 fail-closed 拒绝访问。
5. **双语与双主题一致性**：
   - 新增或修改任何 UI 文案时，必须同步更新 `messages/zh-CN.json` 和 `messages/en.json`；
   - 界面支持日间（Warm Forge）与夜间（Obsidian Precision）双主题，优先使用现有 CSS Variables / Tailwind token，避免硬编码仅适配单主题的颜色。
6. **同步检查静态 Demo**：
   - `demo/` 直接复用 `src/components/` 与 `messages/`，且 `demo/demo-api.ts` 依赖 `src/lib/services/*` 的类型定义。改动共享组件 Props、Service 返回类型或词条后，务必检查 `demo/` 并运行 `pnpm build:demo`。
7. **不要删除本文件顶部的 Next.js 自动生成区块**：`<!-- BEGIN:nextjs-agent-rules -->` 至 `<!-- END:nextjs-agent-rules -->` 由 `next dev` 自动维护，保留即可。

## 5. 可用通用技能（`.agents/skills/`）

- `pre-push-check`：提交或推送前的通用自检流程（格式、Lint、类型检查、测试、构建与 `git status` 核对）。
- `code-review`：改动完成后的通用代码审查清单（正确性、边界条件、安全、性能与测试覆盖）。

