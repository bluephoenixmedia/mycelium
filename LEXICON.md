# Mycelium

A clean-room local MCP context server and incremental documentation generator with git commit-sha freshness stamps, designed for Holon pods.

## Language

**Component**:
A named logical slice of a repository's documentation (such as `holon`, `docs`, or a subsystem name) mapped to one or more paths in `mycelium.json` or auto-discovered by default.
_Avoid_: collection, namespace, bucket

**Chunk**:
A single heading-scoped section extracted from a Markdown document, carrying its component name, repo-relative source path, heading breadcrumb, and text body.
_Avoid_: passage, snippet, embedding

**Stamp**:
The freshness metadata echoed on every `mycelium_query`, `mycelium_status`, and `mycelium_fetch` response: `commitSha`, `buildTime`, `indexedPaths`, `freshness` (`fresh`, `stale`, or `unknown`), and `commitsBehind`.
_Avoid_: version, watermark

**Index Adapter**:
The pluggable retrieval seam (`SearchIndex`) behind Mycelium's serving layer. v1 ships a deterministic local BM25 adapter; future adapters (such as local embeddings or hybrid search) plug into the same interface without changing the MCP contract.
_Avoid_: search backend, vector store
