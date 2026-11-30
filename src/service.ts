import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Bm25Index } from "./bm25-index.js";
import { chunkMarkdown } from "./chunker.js";
import { discoverComponentFiles, loadConfig } from "./config.js";
import type { SearchIndex } from "./index-adapter.js";
import { captureHeadSha, computeLiveStamp } from "./stamp.js";
import type {
  Chunk,
  ComponentStatus,
  FetchResponse,
  MyceliumConfig,
  QueryResponse,
  SearchOptions,
  StatusResponse,
} from "./types.js";

export class MyceliumService {
  private readonly repoRoot: string;
  private readonly searchIndex: SearchIndex;
  private config: MyceliumConfig = { components: {} };
  private indexedPaths: string[] = [];
  private indexedCommitSha: string | null = null;
  private buildTime = new Date().toISOString();
  private componentStats: ComponentStatus[] = [];
  private fileStore = new Map<string, { component: string; content: string }>();
  private totalChunks = 0;

  constructor(repoRoot: string, searchIndex: SearchIndex = new Bm25Index()) {
    this.repoRoot = resolve(repoRoot);
    this.searchIndex = searchIndex;
    this.rebuild();
  }

  rebuild(): void {
    this.config = loadConfig(this.repoRoot);
    const { files, indexedPaths } = discoverComponentFiles(this.repoRoot, this.config);
    this.indexedPaths = indexedPaths;
    this.indexedCommitSha = captureHeadSha(this.repoRoot);
    this.buildTime = new Date().toISOString();
    this.fileStore.clear();

    const allChunks: Chunk[] = [];
    const byComponent = new Map<string, { files: number; chunks: number; paths: string[] }>();

    for (const [name, paths] of Object.entries(this.config.components)) {
      byComponent.set(name, { files: 0, chunks: 0, paths });
    }

    for (const file of files) {
      const content = readFileSync(file.absolutePath, "utf8");
      this.fileStore.set(file.sourcePath, { component: file.component, content });
      const chunks = chunkMarkdown(file.component, file.sourcePath, content);
      allChunks.push(...chunks);

      const stat = byComponent.get(file.component);
      if (stat) {
        stat.files += 1;
        stat.chunks += chunks.length;
      }
    }

    this.totalChunks = allChunks.length;
    this.componentStats = [...byComponent.entries()].map(([name, s]) => ({
      name,
      files: s.files,
      chunks: s.chunks,
      paths: s.paths,
    }));

    this.searchIndex.index(allChunks);
  }

  private liveStamp() {
    return computeLiveStamp(
      this.repoRoot,
      this.indexedCommitSha,
      this.buildTime,
      this.indexedPaths,
    );
  }

  status(): StatusResponse {
    return {
      repoRoot: this.repoRoot,
      components: this.componentStats,
      totalFiles: this.fileStore.size,
      totalChunks: this.totalChunks,
      stamp: this.liveStamp(),
    };
  }

  query(q: string, options?: SearchOptions): QueryResponse {
    return {
      query: q,
      hits: this.searchIndex.search(q, options),
      stamp: this.liveStamp(),
    };
  }

  fetch(sourcePath: string): FetchResponse {
    const normalized = sourcePath.replace(/\\/g, "/").replace(/^\.\//, "");
    const entry = this.fileStore.get(normalized);
    return {
      sourcePath: normalized,
      component: entry?.component ?? null,
      content: entry?.content ?? null,
      found: Boolean(entry),
      stamp: this.liveStamp(),
    };
  }
}
