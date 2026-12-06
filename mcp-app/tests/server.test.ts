import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { PipeDeckClient } from "../src/server/client.js";
import { APP_RESOURCE_URI, createPipeDeckMcpServer } from "../src/server/server.js";

async function createConnectedTestPair(clientOptions: ConstructorParameters<typeof PipeDeckClient>[0] = { forceDemo: true }) {
  const apiClient = new PipeDeckClient(clientOptions);
  const server = createPipeDeckMcpServer({ client: apiClient });
  const mcpClient = new Client({ name: "test-host", version: "1.0.0" });

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([
    server.connect(serverTransport),
    mcpClient.connect(clientTransport),
  ]);

  return { server, mcpClient };
}

describe("PipeDeckClient", () => {
  it("returns demo overview and supports filtering", async () => {
    const client = new PipeDeckClient({ forceDemo: true });
    const all = await client.getOverview();
    expect(all.connection.mode).toBe("demo");
    expect(all.data.items.length).toBeGreaterThanOrEqual(4);

    const failedOnly = await client.getOverview({ status: "failed" });
    expect(failedOnly.data.items.every((p) => p.status === "failed")).toBe(true);
  });

  it("falls back to demo mode when configured PIPEDECK_URL is unreachable", async () => {
    const client = new PipeDeckClient({
      baseUrl: "http://127.0.0.1:1",
      timeoutMs: 1_500,
    });
    const res = await client.getOverview();
    expect(res.connection.mode).toBe("fallback-demo");
    expect(res.connection.fallbackReason).toContain("127.0.0.1:1");
    expect(res.data.items.length).toBeGreaterThan(0);
  });

  it("enforces one-time preview confirmation token for demo write actions", async () => {
    const client = new PipeDeckClient({ forceDemo: true });
    const preview = await client.previewAction({
      action: "retry",
      projectId: 103,
      ref: "develop",
      pipelineId: 4811,
    });
    expect(preview.data.allowed).toBe(true);
    expect(preview.data.confirmationToken.length).toBeGreaterThanOrEqual(16);

    const firstExec = await client.executeAction(preview.data.confirmationToken);
    expect(firstExec.data.ok).toBe(true);
    expect(firstExec.data.audit?.action).toBe("retry");

    // Reusing the same token must fail
    const secondExec = await client.executeAction(preview.data.confirmationToken);
    expect(secondExec.data.ok).toBe(false);
    expect(secondExec.data.code).toBe("expired");
  });
});

describe("PipeDeck MCP Server", () => {
  it("exposes UI resource with SEP-1865 MIME type and Antigravity entrypoints", async () => {
    const { mcpClient, server } = await createConnectedTestPair();
    try {
      const resources = await mcpClient.listResources();
      const uiResource = resources.resources.find((r) => r.uri === APP_RESOURCE_URI);
      expect(uiResource).toBeDefined();
      expect(uiResource?.mimeType).toBe(RESOURCE_MIME_TYPE);

      const readRes = await mcpClient.readResource({ uri: APP_RESOURCE_URI });
      expect(readRes.contents[0]?.mimeType).toBe(RESOURCE_MIME_TYPE);
      expect("text" in readRes.contents[0] && readRes.contents[0].text.length).toBeGreaterThan(50);

      const tools = await mcpClient.listTools();
      const openTool = tools.tools.find((t) => t.name === "open_pipedeck");
      expect(openTool).toBeDefined();
      expect((openTool?._meta as Record<string, unknown>)?.["com.google.antigravity/ui"]).toEqual({
        entrypoints: [
          { type: "aux_pane", title: "PipeDeck" },
          { type: "global", title: "PipeDeck" },
        ],
      });

      // Write actions must be app-only (hidden from model)
      const execTool = tools.tools.find((t) => t.name === "app_action_execute");
      expect(
        ((execTool?._meta as Record<string, { visibility?: string[] }>)?.ui?.visibility),
      ).toEqual(["app"]);
    } finally {
      await mcpClient.close();
      await server.close();
    }
  });

  it("handles empty `{}` call to open_pipedeck for entrypoint launches", async () => {
    const { mcpClient, server } = await createConnectedTestPair();
    try {
      const result = await mcpClient.callTool({ name: "open_pipedeck", arguments: {} });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toBeDefined();
      const sc = result.structuredContent as { view: string; overview?: { items: unknown[] } };
      expect(sc.view).toBe("overview");
      expect(sc.overview?.items.length).toBeGreaterThan(0);
    } finally {
      await mcpClient.close();
      await server.close();
    }
  });

  it("returns sanitized job trace and metrics", async () => {
    const { mcpClient, server } = await createConnectedTestPair();
    try {
      const traceRes = await mcpClient.callTool({
        name: "pipedeck_job_trace",
        arguments: { projectId: 103, pipelineId: 4811, jobId: 912 },
      });
      const sc = traceRes.structuredContent as { trace?: { text: string } };
      expect(sc.trace?.text).toContain("AssertionError");
      expect(sc.trace?.text).toContain("[MASKED]");

      const metricsRes = await mcpClient.callTool({
        name: "pipedeck_metrics",
        arguments: { projectId: 101, days: 30 },
      });
      const msc = metricsRes.structuredContent as { metrics?: { days: number; totalRuns: number } };
      expect(msc.metrics?.days).toBe(30);
      expect(msc.metrics?.totalRuns).toBeGreaterThan(0);
    } finally {
      await mcpClient.close();
      await server.close();
    }
  });
});
