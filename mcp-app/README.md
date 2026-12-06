# PipeDeck MCP App

为 **PipeDeck**（GitLab 多项目 CI/CD 统一监控面板）配套打造的交互式 **MCP App**，同时兼容 **Antigravity**（支持对话内 inline、侧边栏面板 `aux_pane`、左侧全局入口 `global`）与标准 **MCP Apps (SEP-1865)** 宿主。

## 核心能力

- **多项目流水线总览**：实时状态矩阵、失败/待审批/运行中/成功快捷筛选、分组与关键词检索、内联 Stage 进度条与一键手动同步。
- **流水线详情与脱敏 Job 日志 + AI 协同排障**：
  - 切换历史流水线、按 Stage 查看所有 Job 状态与耗时。
  - 点击 Job 查看脱敏实时日志（ANSI 剥离 + `[MASKED]` 掩码），支持关键词过滤。
  - 一键 **「发送日志让 AI 诊断根因」**（`app.sendMessage`）或 **「附加日志为对话上下文」**（`app.updateModelContext`），自动按宿主能力显隐。
- **指标统计图表**：支持 `7 / 30 / 90 天` 窗口切换，展示总执行量、成功率、失败次数、平均耗时及每日执行趋势图。
- **通知中心**：展示失败、待审批、超时与恢复事件，支持一键跳转排查或发送给 AI 分析。
- **安全两步写操作台**：支持 `create` / `retry` / `cancel` / `play` 及自定义 CI 变量，强制先生成 2 分钟一次性预览令牌并核对最新 Commit SHA，再由人工确认执行并记录审计日志（写操作工具设为 `app-only`，防止模型未经确认误触发）。
- **无痛连接与 Demo 自动回退**：通过 `PIPEDECK_URL` 连接运行中的 PipeDeck 实例；若未配置或目标服务暂不可达，自动平滑回退到内置 Demo 数据并在顶部提示。

## 构建与测试

```bash
cd mcp-app
pnpm install
pnpm run typecheck
pnpm run build
pnpm run test
```

构建产物：
- `dist/ui/index.html`：单文件自包含前端（Vite + `vite-plugin-singlefile`）
- `dist/server/index.mjs`：单文件自包含 MCP Server（`esbuild` 打包，零外部运行时依赖）

## 安装为 Antigravity 本地 Plugin

一键打包并安装到 `~/.gemini/config/plugins/pipedeck/`：

```bash
pnpm --dir mcp-app run install:plugin
```

安装完成后，Antigravity 会自动发现 `pipedeck` 插件，你可以通过以下入口使用：
1. 对话中直接让 AI 调用 `open_pipedeck` / `pipedeck_overview` / `pipedeck_job_trace` 等工具；
2. 侧边栏 `+` 菜单中的 **PipeDeck** 面板（`aux_pane`）；
3. 左侧导航栏的 **PipeDeck** 全局入口（`global`）。

如需修改连接的 PipeDeck 服务地址，编辑 `~/.gemini/config/plugins/pipedeck/mcp_config.json` 中的 `env.PIPEDECK_URL`（默认 `http://127.0.0.1:3000`）即可。

## 在其他支持 MCP Apps (SEP-1865) 的客户端中使用

```json
{
  "mcpServers": {
    "pipedeck": {
      "command": "node",
      "args": ["/absolute/path/to/gitlab-cicd-dashboard/mcp-app/dist/server/index.mjs"],
      "env": {
        "PIPEDECK_URL": "http://127.0.0.1:3000"
      }
    }
  }
}
```

### 可选环境变量与 CLI 参数

| 配置项 | 说明 |
| --- | --- |
| `PIPEDECK_URL` / `--url` | PipeDeck Web 服务地址，如 `http://127.0.0.1:3000`。 |
| `PIPEDECK_DEMO_MODE=true` / `--demo` | 强制启用内置 Demo 数据，不请求外部 HTTP 服务。 |
| `PIPEDECK_AUTH_COOKIE` | 可选：当远程 PipeDeck 启用 OAuth 写操作鉴权时透传 Cookie。 |
| `PIPEDECK_APP_HTML` / `--html` | 开发调试用：指定自定义 `index.html` 路径，修改 UI 后重新打开视图即可生效，无需重启 Server。 |
