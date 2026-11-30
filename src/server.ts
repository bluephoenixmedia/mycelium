import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { MyceliumService } from "./service.js";

export function createMyceliumServer(service: MyceliumService): McpServer {
  const server = new McpServer({
    name: "mycelium",
    version: "0.1.0",
  });

  server.tool(
    "mycelium_status",
    "Report indexed components, chunk counts, indexed paths, and live git commit-sha freshness against HEAD.",
    {},
    async () => {
      const res = service.status();
      return {
        content: [{ type: "text", text: JSON.stringify(res, null, 2) }],
      };
    },
  );

  server.tool(
    "mycelium_query",
    "Search indexed project documentation by natural-language query, optionally filtered by component names. Every response echoes the git commit-sha freshness stamp.",
    {
      query: z.string().min(1).describe("Natural-language search query"),
      components: z
        .array(z.string())
        .optional()
        .describe("Optional component names to filter results"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(25)
        .optional()
        .describe("Maximum number of chunks to return (default 8)"),
    },
    async ({ query, components, limit }) => {
      const res = service.query(query, { components, limit });
      return {
        content: [{ type: "text", text: JSON.stringify(res, null, 2) }],
      };
    },
  );

  server.tool(
    "mycelium_fetch",
    "Read one indexed Markdown document whole by repo-relative path, echoing the git commit-sha freshness stamp.",
    {
      sourcePath: z
        .string()
        .min(1)
        .describe("Repo-relative path to an indexed Markdown document"),
    },
    async ({ sourcePath }) => {
      const res = service.fetch(sourcePath);
      return {
        content: [{ type: "text", text: JSON.stringify(res, null, 2) }],
      };
    },
  );

  server.tool(
    "mycelium_refresh",
    "Rebuild the in-memory Mycelium index from disk and return the updated status and fresh commit-sha stamp.",
    {},
    async () => {
      service.rebuild();
      const res = service.status();
      return {
        content: [{ type: "text", text: JSON.stringify(res, null, 2) }],
      };
    },
  );

  return server;
}

export async function startStdioServer(repoRoot: string): Promise<void> {
  const service = new MyceliumService(repoRoot);
  const server = createMyceliumServer(service);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
