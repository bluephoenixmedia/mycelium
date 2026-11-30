import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { MyceliumService } from "./service.js";

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function writeAndCommit(repoDir: string, relPath: string, content: string, msg: string): string {
  const full = join(repoDir, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, "utf8");
  git(repoDir, ["add", relPath]);
  git(repoDir, ["commit", "-m", msg]);
  return git(repoDir, ["rev-parse", "HEAD"]);
}

function withFixtureRepo(fn: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "mycelium-service-test-"));
  try {
    git(dir, ["init"]);
    git(dir, ["config", "user.email", "test@example.com"]);
    git(dir, ["config", "user.name", "Test User"]);

    writeAndCommit(
      dir,
      "LEXICON.md",
      [
        "# Billing Domain",
        "",
        "## Language",
        "",
        "**LedgerEntry**:",
        "An immutable debit or credit posted to an Account.",
      ].join("\n"),
      "Add LEXICON.md",
    );

    writeAndCommit(
      dir,
      "docs/architecture.md",
      [
        "# Architecture",
        "",
        "## Payment Gateway",
        "All outbound payment settlements pass through the Stripe adapter seam.",
        "",
        "## Retry Policy",
        "Failed webhooks retry with exponential backoff up to five attempts.",
      ].join("\n"),
      "Add architecture doc",
    );

    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("auto-discovers holon and docs components and ranks BM25 query hits with echoed commit stamp", () => {
  withFixtureRepo((dir) => {
    const svc = new MyceliumService(dir);
    const status = svc.status();

    assert.equal(status.stamp.freshness, "fresh");
    assert.equal(status.stamp.commitsBehind, 0);
    assert.ok(status.stamp.commitSha && status.stamp.commitSha.length === 40);
    assert.ok(status.components.some((c) => c.name === "holon"));
    assert.ok(status.components.some((c) => c.name === "docs"));

    const res = svc.query("exponential backoff webhook retries");
    assert.equal(res.stamp.freshness, "fresh");
    assert.ok(res.hits.length >= 1);
    assert.equal(res.hits[0].sourcePath, "docs/architecture.md");
    assert.match(res.hits[0].heading, /Retry Policy/);

    const holonOnly = svc.query("immutable debit LedgerEntry", { components: ["holon"] });
    assert.ok(holonOnly.hits.length >= 1);
    assert.ok(holonOnly.hits.every((h) => h.component === "holon"));
  });
});

test("detects staleness when a commit touches an indexed path and ignores unindexed paths", () => {
  withFixtureRepo((dir) => {
    const svc = new MyceliumService(dir);
    assert.equal(svc.status().stamp.freshness, "fresh");

    // Commit to an unindexed path: must stay fresh.
    writeAndCommit(dir, "notes/scratch.txt", "unrelated\n", "Unindexed note");
    assert.equal(svc.status().stamp.freshness, "fresh");
    assert.equal(svc.status().stamp.commitsBehind, 0);

    // Commit to an indexed path: must flip to stale and echo on query.
    writeAndCommit(dir, "docs/architecture.md", "# Architecture\n\nUpdated content.\n", "Update docs");
    const q = svc.query("architecture");
    assert.equal(q.stamp.freshness, "stale");
    assert.equal(q.stamp.commitsBehind, 1);
    assert.deepEqual(q.stamp.changedFiles, ["docs/architecture.md"]);

    // Rebuilding restores freshness to the new HEAD.
    svc.rebuild();
    assert.equal(svc.status().stamp.freshness, "fresh");
    assert.equal(svc.status().stamp.commitsBehind, 0);
  });
});

test("mycelium_fetch returns full indexed document and rejects unknown or traversal paths", () => {
  withFixtureRepo((dir) => {
    const svc = new MyceliumService(dir);
    const found = svc.fetch("LEXICON.md");
    assert.equal(found.found, true);
    assert.equal(found.component, "holon");
    assert.match(found.content ?? "", /LedgerEntry/);
    assert.equal(found.stamp.freshness, "fresh");

    const traversal = svc.fetch("../package.json");
    assert.equal(traversal.found, false);
    assert.equal(traversal.content, null);
  });
});

test("respects custom mycelium.json component mappings", () => {
  withFixtureRepo((dir) => {
    writeAndCommit(
      dir,
      "mycelium.json",
      JSON.stringify({ components: { custom: ["docs/architecture.md"] } }, null, 2),
      "Add mycelium.json",
    );
    const svc = new MyceliumService(dir);
    const status = svc.status();
    assert.deepEqual(
      status.components.map((c) => c.name),
      ["custom"],
    );
    assert.equal(status.totalFiles, 1);
  });
});
