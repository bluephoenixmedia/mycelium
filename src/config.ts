import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { MyceliumConfig } from "./types.js";

const DEFAULT_IGNORE = new Set([".git", "node_modules", ".scratch", "dist", ".mycelium-cache"]);

function toPosix(p: string): string {
  return p.replace(/\\/g, "/");
}

export function loadConfig(repoRoot: string): MyceliumConfig {
  const configPath = join(repoRoot, "mycelium.json");
  if (existsSync(configPath)) {
    const raw = JSON.parse(readFileSync(configPath, "utf8")) as Partial<MyceliumConfig>;
    if (raw.components && typeof raw.components === "object") {
      return {
        components: raw.components,
        ignore: Array.isArray(raw.ignore) ? raw.ignore : [],
      };
    }
  }

  // Zero-config auto-discovery: holon artifacts + docs/README.
  const components: Record<string, string[]> = {};

  const holonCandidates = ["LEXICON.md", "LEXICON-MAP.md", "docs/adr"].filter((p) =>
    existsSync(join(repoRoot, p)),
  );
  if (holonCandidates.length > 0) {
    components.holon = holonCandidates;
  }

  const docsCandidates = ["docs", "README.md"].filter((p) =>
    existsSync(join(repoRoot, p)),
  );
  if (docsCandidates.length > 0) {
    components.docs = docsCandidates;
  }

  return { components, ignore: [] };
}

function walkMarkdown(dir: string, ignoreSet: Set<string>): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (ignoreSet.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkMarkdown(full, ignoreSet));
    } else if (entry.name.toLowerCase().endsWith(".md")) {
      out.push(full);
    }
  }
  return out;
}

export interface DiscoveredFile {
  component: string;
  sourcePath: string;
  absolutePath: string;
}

export function discoverComponentFiles(
  repoRoot: string,
  config: MyceliumConfig,
): { files: DiscoveredFile[]; indexedPaths: string[] } {
  const ignoreSet = new Set([...DEFAULT_IGNORE, ...(config.ignore ?? [])]);
  const files: DiscoveredFile[] = [];
  const indexedPathsSet = new Set<string>();
  const seenByComponent = new Map<string, Set<string>>();

  for (const [component, paths] of Object.entries(config.components)) {
    const seen = new Set<string>();
    seenByComponent.set(component, seen);

    for (const rel of paths) {
      const target = resolve(repoRoot, rel);
      if (!existsSync(target)) continue;
      indexedPathsSet.add(toPosix(rel));

      const stat = statSync(target);
      const found = stat.isDirectory() ? walkMarkdown(target, ignoreSet) : [target];

      for (const abs of found) {
        const posixRel = toPosix(relative(repoRoot, abs));
        if (seen.has(posixRel)) continue;
        seen.add(posixRel);
        files.push({ component, sourcePath: posixRel, absolutePath: abs });
      }
    }
  }

  return {
    files,
    indexedPaths: [...indexedPathsSet].sort(),
  };
}
