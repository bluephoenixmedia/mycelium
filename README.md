# Mycelium

Clean-room local MCP context server and incremental documentation generator with git commit-sha freshness stamps.

Mycelium implements the `holon-skills` context contract (`query`, `status`, `fetch`): agents query project documentation cheaply for orientation while always seeing whether the index is fresh or stale relative to `HEAD`, and still read source files straight from disk before editing or testing.

## MCP Tools

- `mycelium_query`: Natural-language BM25 search over all or selected components, returning ranked chunks with source paths and an echoed `stamp`.
- `mycelium_status`: Reports indexed components, chunk counts, indexed paths, and live git commit-sha freshness against `HEAD`.
- `mycelium_fetch`: Reads one indexed document whole by repo-relative path, echoing the `stamp`.

## Quick start

```bash
npm install
npm run build
npm test
```

Run as a stdio MCP server against any repository:

```bash
node dist/cli.js --root /path/to/repo
```

Or register in a project's `.mcp.json`:

```json
{
  "mcpServers": {
    "mycelium": {
      "command": "node",
      "args": ["/path/to/mycelium/dist/cli.js", "--root", "."]
    }
  }
}
```

## Optional `mycelium.json`

Place `mycelium.json` at a target repository's root to declare custom components:

```json
{
  "components": {
    "holon": ["LEXICON.md", "LEXICON-MAP.md", "docs/adr"],
    "docs": ["docs", "README.md"]
  }
}
```

Without `mycelium.json`, Mycelium auto-discovers `holon` (`LEXICON.md`, `LEXICON-MAP.md`, `docs/adr`) and `docs` (`docs`, `README.md`), ignoring `.git`, `node_modules`, and `.scratch`.

## License

MIT
