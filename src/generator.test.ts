import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { generateMyceliumSite } from "./generator.js";
import { MyceliumService } from "./service.js";

function git(cwd: string, args: string[]): void {
  execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
}

function writeFile(root: string, rel: string, content: string): void {
  const full = join(root, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, "utf8");
}

test("manifest-diff generator creates, skips unchanged, updates modified, and removes deleted module docs", () => {
  const dir = mkdtempSync(join(tmpdir(), "mycelium-gen-test-"));
  try {
    git(dir, ["init"]);
    git(dir, ["config", "user.email", "test@example.com"]);
    git(dir, ["config", "user.name", "Test User"]);

    writeFile(
      dir,
      "src/ledger.ts",
      [
        "// Core ledger domain module.",
        'import { formatMoney } from "./money.js";',
        "export function createLedgerEntry(amount: number) { return formatMoney(amount); }",
        "export interface LedgerEntry { amount: number; }",
      ].join("\n"),
    );
    writeFile(
      dir,
      "src/money.ts",
      "export function formatMoney(n: number) { return `$${n}`; }\n",
    );
    git(dir, ["add", "."]);
    git(dir, ["commit", "-m", "Initial source"]);

    // First run: creates both pages and writes mycelium.json.
    const r1 = generateMyceliumSite({ repoRoot: dir, initConfig: true });
    assert.deepEqual(r1.created, ["src/ledger.ts", "src/money.ts"]);
    assert.deepEqual(r1.updated, []);
    assert.deepEqual(r1.unchanged, []);
    assert.deepEqual(r1.removed, []);
    assert.equal(existsSync(join(dir, "mycelium.json")), true);

    const ledgerDoc = readFileSync(join(dir, "docs/mycelium/src-ledger-ts.md"), "utf8");
    assert.match(ledgerDoc, /Core ledger domain module/);
    assert.match(ledgerDoc, /createLedgerEntry/);
    assert.match(ledgerDoc, /LedgerEntry/);
    assert.match(ledgerDoc, /\.\/money\.js/);

    // Second run with one modified and one deleted file.
    writeFile(
      dir,
      "src/ledger.ts",
      "export function createLedgerEntry(amount: number) { return amount; }\n",
    );
    rmSync(join(dir, "src/money.ts"));

    const r2 = generateMyceliumSite({ repoRoot: dir });
    assert.deepEqual(r2.created, []);
    assert.deepEqual(r2.updated, ["src/ledger.ts"]);
    assert.deepEqual(r2.removed, ["src/money.ts"]);
    assert.equal(existsSync(join(dir, "docs/mycelium/src-money-ts.md")), false);

    // Third run with no changes: everything unchanged.
    const r3 = generateMyceliumSite({ repoRoot: dir });
    assert.deepEqual(r3.unchanged, ["src/ledger.ts"]);
    assert.deepEqual(r3.created, []);
    assert.deepEqual(r3.updated, []);

    // Serving layer immediately indexes and queries the generated Mycelium site.
    const svc = new MyceliumService(dir);
    const q = svc.query("createLedgerEntry", { components: ["mycelium-site"] });
    assert.ok(q.hits.length >= 1);
    assert.equal(q.hits[0].sourcePath, "docs/mycelium/src-ledger-ts.md");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
