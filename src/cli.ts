#!/usr/bin/env node
import { resolve } from "node:path";
import { generateMyceliumSite } from "./generator.js";
import { startStdioServer } from "./server.js";
import { MyceliumService } from "./service.js";

function parseArgs(argv: string[]) {
  const positionals: string[] = [];
  let root = process.cwd();
  let outDir = "docs/mycelium";
  const srcDirs: string[] = [];
  let initConfig = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--root" && argv[i + 1]) {
      root = resolve(argv[++i]);
    } else if (arg === "--out" && argv[i + 1]) {
      outDir = argv[++i];
    } else if (arg === "--src" && argv[i + 1]) {
      srcDirs.push(argv[++i]);
    } else if (arg === "--init-config") {
      initConfig = true;
    } else if (!arg.startsWith("-")) {
      positionals.push(arg);
    }
  }

  return {
    command: positionals[0] ?? "serve",
    root,
    outDir,
    srcDirs,
    initConfig,
  };
}

const args = parseArgs(process.argv.slice(2));

if (args.command === "generate") {
  const result = generateMyceliumSite({
    repoRoot: args.root,
    outDir: args.outDir,
    srcDirs: args.srcDirs.length > 0 ? args.srcDirs : undefined,
    initConfig: args.initConfig,
  });
  console.log(JSON.stringify(result, null, 2));
} else if (args.command === "status") {
  const svc = new MyceliumService(args.root);
  console.log(JSON.stringify(svc.status(), null, 2));
} else {
  startStdioServer(args.root).catch((err) => {
    console.error("Mycelium MCP server failed:", err);
    process.exit(1);
  });
}
