---
name: pre-push-check
description: 提交或推送代码前的通用自检流程。按项目 package.json / AGENTS.md 依次运行格式检查、Lint、类型检查、单元测试与生产构建，并核对 git status 防止误提交敏感文件。在完成开发、修复 bug 或准备提交前使用。
---

# 提交前通用自检（Pre-Push Check）

在准备 `git commit` 或 `git push` 前，按以下顺序执行检查：

## 1. 读取项目校验命令
优先以当前仓库的 `AGENTS.md` 和 `package.json`（及 `.github/workflows/` CI 配置）为准，确认需要执行的脚本。

## 2. 依次执行核心检查
```bash
pnpm format:check   # 若失败，运行 pnpm format 后复检
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```
- 若仓库包含独立子项目（如 `mcp-app/`）或静态构建目标（如 `build:demo`），且本次改动涉及它们，顺带运行对应的校验与构建命令。
- 任意一步失败都必须先修复，禁止用 `--no-verify` 或跳过检查的方式强行提交。

## 3. 核对 Git 状态与变更范围
- 运行 `git status` 与 `git diff --stat`：
  - 确认没有误纳入 `.env`、本地数据库文件（`*.db`）、日志、临时文件或私有文档。
  - 确认没有夹带与本次任务无关的改动。
- 若新增了环境变量、配置项或公共命令，确认 `.env.example` 与 `README.md` 已同步更新。
