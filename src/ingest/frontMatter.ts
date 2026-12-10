import { DOC_TAGS, type DocTag } from "../types.js";

export interface DocumentMeta {
  docId: string;
  title: string;
  tag: DocTag;
  version: string;
  date: string;
}

export class DocumentFormatError extends Error {}

/** Splits `---` delimited front matter (flat `key: value` lines) from the Markdown body. */
export function parseDocument(raw: string, source: string): { meta: DocumentMeta; body: string } {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!match) throw new DocumentFormatError(`${source}: missing front matter`);

  const fields = new Map<string, string>();
  for (const line of (match[1] ?? "").split("\n")) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const separator = line.indexOf(":");
    if (separator < 1) throw new DocumentFormatError(`${source}: bad front matter line "${line}"`);
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim().replace(/^["']|["']$/g, "");
    fields.set(key, value);
  }

  const required = (key: string): string => {
    const value = fields.get(key);
    if (!value) throw new DocumentFormatError(`${source}: front matter needs "${key}"`);
    return value;
  };

  const tag = required("team");
  if (!DOC_TAGS.includes(tag as DocTag)) {
    throw new DocumentFormatError(`${source}: unknown team "${tag}"`);
  }

  return {
    meta: {
      docId: required("doc_id"),
      title: required("title"),
      tag: tag as DocTag,
      version: required("version"),
      date: required("date"),
    },
    body: match[2] ?? "",
  };
}

/** Compares dotted numeric versions such as "2.0" and "10.1". */
export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const right = b.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}
