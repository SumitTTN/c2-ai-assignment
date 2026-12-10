import type { Chunk } from "../types.js";
import type { DocumentMeta } from "./frontMatter.js";

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Splits a Markdown body at headings up to `splitLevel` (2 = chapters, 3 = subsections).
 * Each chunk keeps its heading path so it can be cited. Headings inside code fences are ignored.
 */
export function splitIntoChunks(meta: DocumentMeta, body: string, splitLevel: 2 | 3): Chunk[] {
  const chunks: Chunk[] = [];
  const usedIds = new Set<string>();
  const headingStack: string[] = [];
  let buffer: string[] = [];
  let inFence = false;
  let currentPath: string[] = ["Overview"];

  const flush = (): void => {
    const text = buffer.join("\n").trim();
    buffer = [];
    if (text === "") return;

    const section = currentPath.join(" > ");
    const baseId = slugify(currentPath.join(" ")) || "overview";
    let sectionId = baseId;
    for (let suffix = 2; usedIds.has(sectionId); suffix += 1) sectionId = `${baseId}-${suffix}`;
    usedIds.add(sectionId);

    chunks.push({
      chunkId: `${meta.docId}#${sectionId}`,
      docId: meta.docId,
      title: meta.title,
      version: meta.version,
      tag: meta.tag,
      section,
      sectionId,
      text,
    });
  };

  for (const line of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const heading = inFence ? null : /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    const level = heading?.[1]?.length ?? 0;

    if (heading && level >= 2 && level <= splitLevel) {
      flush();
      headingStack.length = level - 2;
      headingStack[level - 2] = (heading[2] ?? "").trim();
      currentPath = headingStack.filter((part) => part !== undefined);
    } else if (heading && level === 1) {
      continue; // the document title lives in the front matter
    } else {
      buffer.push(line);
    }
  }
  flush();
  return chunks;
}
