import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(scriptDir, "..");
const repoRoot = path.resolve(appRoot, "..");

const targetDir = path.join(os.homedir(), ".gemini", "config", "plugins", "pipedeck");
const distServerSrc = path.join(appRoot, "dist", "server", "index.mjs");
const distUiSrc = path.join(appRoot, "dist", "ui", "index.html");

if (!fs.existsSync(distServerSrc) || !fs.existsSync(distUiSrc)) {
  console.error(
    "[install-plugin] Missing build artifacts. Run `pnpm --dir mcp-app run build` first.",
  );
  process.exit(1);
}

fs.mkdirSync(path.join(targetDir, "dist", "server"), { recursive: true });
fs.mkdirSync(path.join(targetDir, "dist", "ui"), { recursive: true });
fs.mkdirSync(path.join(targetDir, "assets"), { recursive: true });

fs.copyFileSync(path.join(scriptDir, "plugin.json"), path.join(targetDir, "plugin.json"));
fs.copyFileSync(path.join(scriptDir, "mcp_config.json"), path.join(targetDir, "mcp_config.json"));
fs.copyFileSync(distServerSrc, path.join(targetDir, "dist", "server", "index.mjs"));
fs.copyFileSync(distUiSrc, path.join(targetDir, "dist", "ui", "index.html"));

const logoSrc = path.join(repoRoot, "public", "logo.svg");
if (fs.existsSync(logoSrc)) {
  fs.copyFileSync(logoSrc, path.join(targetDir, "assets", "logo.svg"));
}

console.log(`[install-plugin] Installed PipeDeck MCP App plugin to: ${targetDir}`);
console.log(
  "[install-plugin] Edit mcp_config.json in that directory if your PipeDeck instance runs on a different PIPEDECK_URL.",
);
