import assert from "node:assert/strict";
import { test } from "node:test";
import { splitIntoChunks } from "../src/ingest/chunker.js";
import { compareVersions, DocumentFormatError, parseDocument } from "../src/ingest/frontMatter.js";
import { loadDocuments } from "../src/ingest/loader.js";

const sample = `---
doc_id: demo
title: "Demo Policy"
team: hr
date: 2026-01-01
version: 1.0
---

# Demo Policy

Intro text.

## Chapter One

### Part A

Alpha text.

### Part B

Beta text.

## Chapter Two

\`\`\`
## not a heading
\`\`\`

Gamma text.
`;

test("parseDocument reads front matter and body", () => {
  const { meta, body } = parseDocument(sample, "demo.md");
  assert.equal(meta.docId, "demo");
  assert.equal(meta.title, "Demo Policy");
  assert.equal(meta.tag, "hr");
  assert.ok(body.includes("Chapter One"));
});

test("parseDocument rejects missing front matter and unknown teams", () => {
  assert.throws(() => parseDocument("# No front matter", "x.md"), DocumentFormatError);
  const badTeam = sample.replace("team: hr", "team: marketing");
  assert.throws(() => parseDocument(badTeam, "x.md"), /unknown team/);
});

test("compareVersions orders dotted numbers", () => {
  assert.ok(compareVersions("2.0", "1.9") > 0);
  assert.ok(compareVersions("1.10", "1.9") > 0);
  assert.equal(compareVersions("1.0", "1"), 0);
});

test("splitting at level 3 gives subsection chunks with heading paths", () => {
  const { meta, body } = parseDocument(sample, "demo.md");
  const chunks = splitIntoChunks(meta, body, 3);
  assert.deepEqual(
    chunks.map((chunk) => chunk.section),
    ["Overview", "Chapter One > Part A", "Chapter One > Part B", "Chapter Two"],
  );
  assert.equal(chunks[1]?.sectionId, "chapter-one-part-a");
  assert.ok(chunks[3]?.text.includes("## not a heading"), "headings inside code fences stay in the text");
});

test("splitting at level 2 keeps subsections inside the chapter", () => {
  const { meta, body } = parseDocument(sample, "demo.md");
  const chunks = splitIntoChunks(meta, body, 2);
  assert.deepEqual(chunks.map((chunk) => chunk.section), ["Overview", "Chapter One", "Chapter Two"]);
  assert.ok(chunks[1]?.text.includes("Alpha text") && chunks[1]?.text.includes("Beta text"));
});

test("the loader drops superseded versions", () => {
  const documents = loadDocuments("data/documents", 3);
  const leave = documents.find((document) => document.meta.docId === "hr-leave-policy");
  assert.equal(leave?.meta.version, "2.0");
  const text = leave?.chunks.map((chunk) => chunk.text).join(" ") ?? "";
  assert.ok(text.includes("26 days"));
  assert.ok(!text.includes("22 days"));
});
