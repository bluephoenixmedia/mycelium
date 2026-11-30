import type { Chunk } from "./types.js";

/**
 * Splits a Markdown document into heading-scoped chunks, keeping a clean
 * heading breadcrumb (e.g. "Title > Section > Subsection") for retrieval.
 */
export function chunkMarkdown(
  component: string,
  sourcePath: string,
  markdown: string,
): Chunk[] {
  const lines = markdown.split(/\r?\n/);
  const chunks: Chunk[] = [];
  const stack: { level: number; title: string }[] = [];
  let buffer: string[] = [];
  let index = 0;

  function flush(): void {
    const text = buffer.join("\n").trim();
    buffer = [];
    if (!text) return;
    const heading =
      stack.length > 0 ? stack.map((h) => h.title).join(" > ") : sourcePath;
    chunks.push({
      id: `${component}:${sourcePath}#${index++}`,
      component,
      sourcePath,
      heading,
      text,
    });
  }

  let inFence = false;
  for (const line of lines) {
    if (/^[ \t]*(`{3,}|~{3,})/.test(line)) {
      inFence = !inFence;
      buffer.push(line);
      continue;
    }

    if (!inFence) {
      const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
      if (headingMatch) {
        flush();
        const level = headingMatch[1].length;
        const title = headingMatch[2].trim();
        while (stack.length > 0 && stack[stack.length - 1].level >= level) {
          stack.pop();
        }
        stack.push({ level, title });
        continue;
      }
    }

    buffer.push(line);
  }

  flush();
  return chunks;
}
