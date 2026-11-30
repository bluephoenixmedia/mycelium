import type { SearchIndex } from "./index-adapter.js";
import type { Chunk, SearchHit, SearchOptions } from "./types.js";

const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from",
  "has", "have", "in", "is", "it", "of", "on", "or", "that", "the",
  "this", "to", "was", "were", "will", "with",
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

interface IndexedDoc {
  chunk: Chunk;
  tf: Map<string, number>;
  length: number;
}

export class Bm25Index implements SearchIndex {
  private docs: IndexedDoc[] = [];
  private df = new Map<string, number>();
  private avgDocLen = 0;

  private readonly k1: number;
  private readonly b: number;

  constructor(options: { k1?: number; b?: number } = {}) {
    this.k1 = options.k1 ?? 1.5;
    this.b = options.b ?? 0.75;
  }

  index(chunks: Chunk[]): void {
    this.docs = [];
    this.df.clear();
    let totalLen = 0;

    for (const chunk of chunks) {
      // Weight heading tokens twice so section titles rank strongly.
      const tokens = [...tokenize(chunk.heading), ...tokenize(chunk.heading), ...tokenize(chunk.text)];
      const tf = new Map<string, number>();
      for (const tok of tokens) {
        tf.set(tok, (tf.get(tok) ?? 0) + 1);
      }
      for (const tok of tf.keys()) {
        this.df.set(tok, (this.df.get(tok) ?? 0) + 1);
      }
      totalLen += tokens.length;
      this.docs.push({ chunk, tf, length: tokens.length });
    }

    this.avgDocLen = this.docs.length > 0 ? totalLen / this.docs.length : 1;
  }

  search(query: string, options: SearchOptions = {}): SearchHit[] {
    const queryTokens = [...new Set(tokenize(query))];
    if (queryTokens.length === 0 || this.docs.length === 0) return [];

    const limit = Math.max(1, options.limit ?? 8);
    const componentFilter =
      options.components && options.components.length > 0
        ? new Set(options.components)
        : null;

    const N = this.docs.length;
    const scored: SearchHit[] = [];

    for (const doc of this.docs) {
      if (componentFilter && !componentFilter.has(doc.chunk.component)) {
        continue;
      }

      let score = 0;
      for (const term of queryTokens) {
        const freq = doc.tf.get(term) ?? 0;
        if (freq === 0) continue;
        const docFreq = this.df.get(term) ?? 0;
        const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
        const denom = freq + this.k1 * (1 - this.b + this.b * (doc.length / this.avgDocLen));
        score += idf * ((freq * (this.k1 + 1)) / denom);
      }

      if (score > 0) {
        scored.push({
          component: doc.chunk.component,
          sourcePath: doc.chunk.sourcePath,
          heading: doc.chunk.heading,
          score: Number(score.toFixed(4)),
          excerpt: doc.chunk.text.slice(0, 600),
        });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.sourcePath.localeCompare(b.sourcePath));
    return scored.slice(0, limit);
  }
}
