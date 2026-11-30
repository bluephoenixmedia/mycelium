#!/usr/bin/env node
import { resolve } from "node:path";
import { startStdioServer } from "./server.js";

function parseRoot(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--root" && argv[i + 1]) {
      return resolve(argv[i + 1]);
    }
  }
  return process.cwd();
}

const repoRoot = parseRoot(process.argv.slice(2));
startStdioServer(repoRoot).catch((err) => {
  console.error("Mycelium MCP server failed:", err);
  process.exit(1);
});
