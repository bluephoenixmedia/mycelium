import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { captureHeadSha } from "./stamp.js";

const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".go"]);
const SKIP_DIRS = new Set([".git", "node_modules", "dist", "build", ".scratch", ".mycelium-cache"]);

export interface GeneratorOptions {
  repoRoot: string;
  srcDirs?: string[];
  outDir?: string;
  initConfig?: boolean;
}

export interface ManifestEntry {
  sha256: string;
  outputPath: string;
}

export interface SiteManifest {
  version: 1;
  generatedAt: string;
  commitSha: string | null;
  files: Record<string, ManifestEntry>;
}

export interface GenerateResult {
  outDir: string;
  commitSha: string | null;
  created: string[];
  updated: string[];
  unchanged: string[];
  removed: string[];
  indexFile: string;
}

function toPosix(p: string): string {
  return p.replace(/\\/g, "/");
}

function sha256(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

function walkSourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkSourceFiles(full));
    } else if (
      CODE_EXTENSIONS.has(extname(entry.name).toLowerCase()) &&
      !/\.(test|spec)\.[^.]+$/i.test(entry.name)
    ) {
      out.push(full);
    }
  }
  return out;
}

export function extractModuleFacts(sourcePath: string, content: string): {
  summary: string | null;
  exports: string[];
  imports: string[];
} {
  const exportsSet = new Set<string>();
  const importsSet = new Set<string>();

  // Leading block or line comment summary.
  let summary: string | null = null;
  const blockComment = content.match(/^\s*\/\*\*?([\s\S]*?)\*\//);
  if (blockComment) {
    summary = blockComment[1]
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*\*\s?/, "").trim())
      .filter(Boolean)
      .join(" ");
  } else {
    const lineComments: string[] = [];
    for (const line of content.split(/\r?\n/)) {
      const m = line.match(/^\s*(?:\/\/|#)\s?(.*)$/);
      if (m && !line.startsWith("#!")) {
        lineComments.push(m[1].trim());
      } else if (line.trim() === "" && lineComments.length === 0) {
        continue;
      } else if (line.startsWith("#!")) {
        continue;
      } else {
        break;
      }
    }
    if (lineComments.length > 0) {
      summary = lineComments.filter(Boolean).join(" ");
    }
  }

  // JS / TS exports
  const tsExportRe =
    /^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function|class|interface|type|const|let|var|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm;
  let m: RegExpExecArray | null;
  while ((m = tsExportRe.exec(content)) !== null) {
    exportsSet.add(m[1]);
  }

  // Python top-level defs/classes
  if (sourcePath.endsWith(".py")) {
    const pyRe = /^(?:async\s+)?(?:def|class)\s+([A-Za-z][A-Za-z0-9_]*)/gm;
    while ((m = pyRe.exec(content)) !== null) {
      if (!m[1].startsWith("_")) exportsSet.add(m[1]);
    }
  }

  // Go exported funcs/types
  if (sourcePath.endsWith(".go")) {
    const goRe = /^(?:func|type)\s+([A-Z][A-Za-z0-9_]*)/gm;
    while ((m = goRe.exec(content)) !== null) {
      exportsSet.add(m[1]);
    }
  }

  // Relative imports (JS/TS)
  const importRe = /from\s+["'](\.[^"']+)["']/g;
  while ((m = importRe.exec(content)) !== null) {
    importsSet.add(m[1]);
  }

  return {
    summary,
    exports: [...exportsSet].sort(),
    imports: [...importsSet].sort(),
  };
}

function moduleSlug(relPosix: string): string {
  return relPosix.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
}

function renderModulePage(
  sourcePath: string,
  commitSha: string | null,
  facts: { summary: string | null; exports: string[]; imports: string[] },
): string {
  const lines = [
    `# ${sourcePath}`,
    "",
    `- **Source:** \`${sourcePath}\``,
    `- **Indexed commit:** \`${commitSha ?? "unknown"}\``,
    "",
  ];

  if (facts.summary) {
    lines.push("## Summary", "", facts.summary, "");
  }

  lines.push("## Exported Symbols", "");
  if (facts.exports.length > 0) {
    for (const sym of facts.exports) {
      lines.push(`- \`${sym}\``);
    }
  } else {
    lines.push("- None detected.");
  }

  lines.push("", "## Local Dependencies", "");
  if (facts.imports.length > 0) {
    for (const imp of facts.imports) {
      lines.push(`- \`${imp}\``);
    }
  } else {
    lines.push("- None.");
  }

  lines.push("");
  return lines.join("\n");
}

function renderIndexPage(
  commitSha: string | null,
  generatedAt: string,
  entries: { sourcePath: string; outputFile: string; exportsCount: number }[],
): string {
  const lines = [
    "# Mycelium Site Index",
    "",
    `- **Generated at:** ${generatedAt}`,
    `- **Commit:** \`${commitSha ?? "unknown"}\``,
    `- **Modules:** ${entries.length}`,
    "",
    "| Source | Exports | Page |",
    "| --- | ---: | --- |",
  ];

  for (const e of entries.sort((a, b) => a.sourcePath.localeCompare(b.sourcePath))) {
    lines.push(`| \`${e.sourcePath}\` | ${e.exportsCount} | [${e.outputFile}](./${e.outputFile}) |`);
  }
  lines.push("");
  return lines.join("\n");
}

export function generateMyceliumSite(options: GeneratorOptions): GenerateResult {
  const repoRoot = resolve(options.repoRoot);
  const outRel = toPosix(options.outDir ?? "docs/mycelium");
  const outAbs = resolve(repoRoot, outRel);
  const manifestPath = join(outAbs, "manifest.json");
  const commitSha = captureHeadSha(repoRoot);
  const generatedAt = new Date().toISOString();

  const srcDirs =
    options.srcDirs && options.srcDirs.length > 0
      ? options.srcDirs
      : ["src", "lib", "packages"].filter((d) => existsSync(join(repoRoot, d)));

  let previous: SiteManifest | null = null;
  if (existsSync(manifestPath)) {
    try {
      previous = JSON.parse(readFileSync(manifestPath, "utf8")) as SiteManifest;
    } catch {
      previous = null;
    }
  }

  mkdirSync(outAbs, { recursive: true });

  const discoveredAbs: string[] = [];
  for (const dir of srcDirs) {
    discoveredAbs.push(...walkSourceFiles(resolve(repoRoot, dir)));
  }

  const nextFiles: Record<string, ManifestEntry> = {};
  const created: string[] = [];
  const updated: string[] = [];
  const unchanged: string[] = [];
  const removed: string[] = [];
  const indexRows: { sourcePath: string; outputFile: string; exportsCount: number }[] = [];

  for (const abs of discoveredAbs) {
    const rel = toPosix(relative(repoRoot, abs));
    const content = readFileSync(abs, "utf8");
    const hash = sha256(content);
    const outFile = `${moduleSlug(rel)}.md`;
    const outPath = join(outAbs, outFile);
    const prev = previous?.files[rel];
    const facts = extractModuleFacts(rel, content);

    indexRows.push({
      sourcePath: rel,
      outputFile: outFile,
      exportsCount: facts.exports.length,
    });

    nextFiles[rel] = { sha256: hash, outputPath: toPosix(join(outRel, outFile)) };

    if (prev && prev.sha256 === hash && existsSync(outPath)) {
      unchanged.push(rel);
      continue;
    }

    writeFileSync(outPath, renderModulePage(rel, commitSha, facts), "utf8");
    if (prev) updated.push(rel);
    else created.push(rel);
  }

  // Remove pages for deleted source files.
  if (previous) {
    for (const [oldSrc, entry] of Object.entries(previous.files)) {
      if (!Object.hasOwn(nextFiles, oldSrc)) {
        const staleAbs = resolve(repoRoot, entry.outputPath);
        if (existsSync(staleAbs)) {
          rmSync(staleAbs, { force: true });
        }
        removed.push(oldSrc);
      }
    }
  }

  const indexFile = join(outAbs, "INDEX.md");
  writeFileSync(indexFile, renderIndexPage(commitSha, generatedAt, indexRows), "utf8");

  const manifest: SiteManifest = {
    version: 1,
    generatedAt,
    commitSha,
    files: nextFiles,
  };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");

  if (options.initConfig) {
    const configPath = join(repoRoot, "mycelium.json");
    if (!existsSync(configPath)) {
      const cfg = {
        components: {
          holon: ["LEXICON.md", "LEXICON-MAP.md", "docs/adr"],
          "mycelium-site": [outRel],
          docs: ["docs", "README.md"],
        },
      };
      writeFileSync(configPath, JSON.stringify(cfg, null, 2) + "\n", "utf8");
    }
  }

  return {
    outDir: outRel,
    commitSha,
    created: created.sort(),
    updated: updated.sort(),
    unchanged: unchanged.sort(),
    removed: removed.sort(),
    indexFile: toPosix(relative(repoRoot, indexFile)),
  };
}
