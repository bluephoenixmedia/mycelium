import { execFileSync } from "node:child_process";
import type { Stamp } from "./types.js";

function runGit(repoRoot: string, args: string[]): string | null {
  try {
    return execFileSync("git", args, {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch {
    return null;
  }
}

export function captureHeadSha(repoRoot: string): string | null {
  return runGit(repoRoot, ["rev-parse", "HEAD"]);
}

export function computeLiveStamp(
  repoRoot: string,
  indexedCommitSha: string | null,
  buildTime: string,
  indexedPaths: string[],
): Stamp {
  if (!indexedCommitSha) {
    return {
      commitSha: null,
      buildTime,
      indexedPaths,
      freshness: "unknown",
      commitsBehind: null,
      changedFiles: [],
    };
  }

  const pathArgs = indexedPaths.length > 0 ? ["--", ...indexedPaths] : [];
  const countRaw = runGit(repoRoot, [
    "rev-list",
    "--count",
    `${indexedCommitSha}..HEAD`,
    ...pathArgs,
  ]);

  if (countRaw === null) {
    return {
      commitSha: indexedCommitSha,
      buildTime,
      indexedPaths,
      freshness: "unknown",
      commitsBehind: null,
      changedFiles: [],
    };
  }

  const commitsBehind = Number.parseInt(countRaw, 10) || 0;
  let changedFiles: string[] = [];

  if (commitsBehind > 0) {
    const diffRaw = runGit(repoRoot, [
      "diff",
      "--name-only",
      `${indexedCommitSha}..HEAD`,
      ...pathArgs,
    ]);
    changedFiles = diffRaw
      ? diffRaw.split(/\r?\n/).map((f) => f.trim()).filter(Boolean)
      : [];
  }

  return {
    commitSha: indexedCommitSha,
    buildTime,
    indexedPaths,
    freshness: commitsBehind === 0 ? "fresh" : "stale",
    commitsBehind,
    changedFiles,
  };
}
