export interface MyceliumConfig {
  components: Record<string, string[]>;
  ignore?: string[];
}

export interface Chunk {
  id: string;
  component: string;
  sourcePath: string;
  heading: string;
  text: string;
}

export interface SearchOptions {
  components?: string[];
  limit?: number;
}

export interface SearchHit {
  component: string;
  sourcePath: string;
  heading: string;
  score: number;
  excerpt: string;
}

export type Freshness = "fresh" | "stale" | "unknown";

export interface Stamp {
  commitSha: string | null;
  buildTime: string;
  indexedPaths: string[];
  freshness: Freshness;
  commitsBehind: number | null;
  changedFiles: string[];
}

export interface ComponentStatus {
  name: string;
  files: number;
  chunks: number;
  paths: string[];
}

export interface StatusResponse {
  repoRoot: string;
  components: ComponentStatus[];
  totalFiles: number;
  totalChunks: number;
  stamp: Stamp;
}

export interface QueryResponse {
  query: string;
  hits: SearchHit[];
  stamp: Stamp;
}

export interface FetchResponse {
  sourcePath: string;
  component: string | null;
  content: string | null;
  found: boolean;
  stamp: Stamp;
}
