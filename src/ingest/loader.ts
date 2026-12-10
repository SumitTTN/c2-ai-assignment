import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Chunk } from "../types.js";
import { splitIntoChunks } from "./chunker.js";
import { compareVersions, parseDocument, type DocumentMeta } from "./frontMatter.js";

export interface LoadedDocument {
  meta: DocumentMeta;
  chunks: Chunk[];
}

/**
 * Loads every `.md` file under `dir`. When several files share a doc_id only the
 * highest version is kept, so a superseded policy can never be retrieved or cited.
 */
export function loadDocuments(dir: string, splitLevel: 2 | 3): LoadedDocument[] {
  const files = readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".md"))
    .sort();

  const latest = new Map<string, { meta: DocumentMeta; body: string }>();
  for (const name of files) {
    const { meta, body } = parseDocument(readFileSync(join(dir, name), "utf8"), name);
    const existing = latest.get(meta.docId);
    if (!existing || compareVersions(meta.version, existing.meta.version) > 0) {
      latest.set(meta.docId, { meta, body });
    }
  }

  return [...latest.values()]
    .sort((a, b) => a.meta.docId.localeCompare(b.meta.docId))
    .map(({ meta, body }) => ({ meta, chunks: splitIntoChunks(meta, body, splitLevel) }));
}
