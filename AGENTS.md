# Mycelium Agent Instructions

- Read `LEXICON.md` before naming modules, interfaces, or tests.
- Keep the retrieval seam (`src/index-adapter.ts`) clean and pluggable: v1 uses pure local BM25 (`src/bm25-index.ts`) with zero external services or model downloads.
- Every MCP tool response (`mycelium_query`, `mycelium_status`, `mycelium_fetch`) must echo the git commit-sha `stamp` so agents can weigh freshness.
- Test through public interfaces using `node:test` (`npm test`).
- No em-dashes in prose or comments.
