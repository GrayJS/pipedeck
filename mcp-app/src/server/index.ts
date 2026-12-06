#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { PipeDeckClient } from "./client.js";
import { createPipeDeckMcpServer } from "./server.js";

function parseArgs(argv: string[]): {
  url?: string;
  demo: boolean;
  htmlPath?: string;
} {
  let url = process.env.PIPEDECK_URL;
  let demo = process.env.PIPEDECK_DEMO_MODE === "true";
  let htmlPath = process.env.PIPEDECK_APP_HTML;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--demo") {
      demo = true;
    } else if (arg === "--url" && argv[i + 1]) {
      url = argv[++i];
    } else if (arg.startsWith("--url=")) {
      url = arg.slice("--url=".length);
    } else if (arg === "--html" && argv[i + 1]) {
      htmlPath = argv[++i];
    } else if (arg.startsWith("--html=")) {
      htmlPath = arg.slice("--html=".length);
    }
  }

  return { url, demo, htmlPath };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const client = new PipeDeckClient({
    baseUrl: args.url,
    forceDemo: args.demo,
    authCookie: process.env.PIPEDECK_AUTH_COOKIE,
  });

  const server = createPipeDeckMcpServer({
    client,
    appHtmlPath: args.htmlPath,
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[pipedeck-mcp-app] Fatal error:", err);
  process.exit(1);
});
