import type { Chunk, SearchHit, SearchOptions } from "./types.js";

/**
 * Pluggable retrieval seam for Mycelium.
 * v1 ships a deterministic local BM25 adapter; local embeddings or hybrid
 * search adapters implement this same interface without changing MCP tools.
 */
export interface SearchIndex {
  index(chunks: Chunk[]): void;
  search(query: string, options?: SearchOptions): SearchHit[];
}
