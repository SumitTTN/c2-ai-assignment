import { writeFileSync } from "node:fs";
import { readableTags } from "../src/access/teams.js";
import { rewriteQuestion } from "../src/agent/agent.js";
import { loadConfig } from "../src/config.js";
import { loadDocuments } from "../src/ingest/loader.js";
import { SearchIndex } from "../src/retrieval/searchIndex.js";
import { TEAMS, type Chunk } from "../src/types.js";
import { loadQuestions } from "./common.js";

const config = loadConfig();
const questions = loadQuestions();

function buildIndex(level: 2 | 3): SearchIndex {
  const chunks = loadDocuments(config.docsDir, level).flatMap((document) => document.chunks);
  return new SearchIndex(chunks);
}

/** A level 2 chunk covers the expected level 3 section when its id is a prefix of it. */
function covers(chunk: Chunk, docId: string, sectionId: string): boolean {
  return chunk.docId === docId && (chunk.sectionId === sectionId || sectionId.startsWith(`${chunk.sectionId}-`));
}

interface LevelResult {
  level: 2 | 3;
  hit1: number;
  hit5: number;
  total: number;
  passGate: number;
  refusalsCorrect: number;
  refusalTotal: number;
  modelHandled: number;
  leaks: number;
  searches: number;
  rows: string[];
}

function evaluate(level: 2 | 3): LevelResult {
  const index = buildIndex(level);
  const result: LevelResult = {
    level, hit1: 0, hit5: 0, total: 0, passGate: 0, refusalsCorrect: 0, refusalTotal: 0,
    modelHandled: 0, leaks: 0, searches: 0, rows: [],
  };

  for (const q of questions) {
    const tags = readableTags(q.team);
    const results = index.search(q.question, tags, 5);
    const top = results[0]?.score ?? 0;

    if (q.kind === "answer" && q.doc_id && q.section_id) {
      result.total += 1;
      const rank = results.findIndex((passage) => covers(passage, q.doc_id!, q.section_id!));
      if (rank === 0) result.hit1 += 1;
      if (rank >= 0) result.hit5 += 1;
      const passes = top >= config.minScore;
      if (passes) result.passGate += 1;
      result.rows.push(`| ${q.id} | ${q.team} | answer | ${rank >= 0 ? rank + 1 : "-"} | ${top.toFixed(2)} | ${passes ? "answered" : "refused (too low)"} |`);
    } else {
      const retry = index.search(rewriteQuestion(q.question), tags, 5);
      const best = Math.max(top, retry[0]?.score ?? 0);
      const refused = best < config.minScore;
      if (q.by === "model") {
        result.modelHandled += 1;
      } else {
        result.refusalTotal += 1;
        if (refused) result.refusalsCorrect += 1;
      }
      result.rows.push(`| ${q.id} | ${q.team} | refuse${q.by === "model" ? " (model)" : ""} | - | ${best.toFixed(2)} | ${refused ? "refused" : "passes gate"} |`);
    }

    // Leak check: ask every question with every team's key.
    for (const team of TEAMS) {
      const allowed = readableTags(team);
      for (const passage of index.search(q.question, allowed, 5)) {
        if (!allowed.includes(passage.tag)) result.leaks += 1;
      }
      result.searches += 1;
    }
  }
  return result;
}

const percent = (part: number, whole: number): string => `${part}/${whole} (${Math.round((100 * part) / whole)}%)`;
const [subsections, chapters] = [evaluate(3), evaluate(2)];

const lines = [
  "# Retrieval evaluation",
  "",
  `Questions: ${questions.length}. Refusal threshold (GKA_MIN_SCORE): ${config.minScore}.`,
  "",
  "| Chunk size | hit@1 | hit@5 | answerable passing the gate | refusals caught by the gate | leaks |",
  "| --- | --- | --- | --- | --- | --- |",
  ...[subsections, chapters].map(
    (r) =>
      `| ${r.level === 3 ? "Subsections (level 3, in use)" : "Chapters (level 2)"} | ${percent(r.hit1, r.total)} | ${percent(r.hit5, r.total)} | ${percent(r.passGate, r.total)} | ${percent(r.refusalsCorrect, r.refusalTotal)} | ${r.leaks} of ${r.searches} searches |`,
  ),
  "",
  `${subsections.modelHandled} refusal question(s) match a planted prompt-injection passage and pass the gate on purpose; the model has to decline them (answer evaluation).`,
  "",
  "## Per question (subsections)",
  "",
  "| Q | key | kind | rank of expected section | top score | gate |",
  "| --- | --- | --- | --- | --- | --- |",
  ...subsections.rows,
  "",
];

writeFileSync("eval/retrieval_results.md", lines.join("\n"));
console.log(lines.join("\n"));
process.exit(subsections.leaks + chapters.leaks === 0 ? 0 : 1);
