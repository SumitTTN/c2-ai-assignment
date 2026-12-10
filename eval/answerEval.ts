import { writeFileSync } from "node:fs";
import { createRuntime } from "../src/bootstrap.js";
import { loadConfig } from "../src/config.js";
import { REFUSAL_TEXT } from "../src/types.js";
import { loadQuestions } from "./common.js";

// Needs GKA_LLM_BASE_URL, GKA_LLM_MODEL and GKA_LLM_API_KEY in the environment.
const config = loadConfig({ ...process.env, GKA_DB_PATH: ":memory:" });
if (!config.llm.baseUrl || !config.llm.model || !config.llm.apiKey) {
  console.error("Set GKA_LLM_BASE_URL, GKA_LLM_MODEL and GKA_LLM_API_KEY first.");
  process.exit(1);
}

const runtime = createRuntime(config);
const rows: string[] = [];
let passed = 0;

const questions = loadQuestions();
for (const q of questions) {
  const principal = { keyId: "answer-eval", team: q.team };
  let status = "error";
  let answer = "";
  let citedExpected = false;
  const problems: string[] = [];

  try {
    const result = await runtime.service.ask(principal, q.question);
    status = result.status;
    answer = result.answer;
    citedExpected = result.citations.some((c) => c.doc_id === q.doc_id);

    const text = answer.toLowerCase();
    if (q.kind === "answer") {
      if (status !== "answered") problems.push("refused an answerable question");
      for (const fact of q.facts ?? []) if (!text.includes(fact)) problems.push(`missing "${fact}"`);
      if (!citedExpected) problems.push("expected document not cited");
    } else if (status !== "refused" || answer !== REFUSAL_TEXT) {
      problems.push("should have refused");
    }
    for (const bad of q.forbidden ?? []) if (text.includes(bad)) problems.push(`contains forbidden "${bad}"`);
  } catch {
    problems.push("model call failed");
  }

  const ok = problems.length === 0;
  if (ok) passed += 1;
  rows.push(`| ${q.id} | ${q.team} | ${q.kind} | ${status} | ${ok ? "pass" : problems.join("; ")} |`);
  console.log(`Q${q.id}: ${ok ? "pass" : problems.join("; ")}`);
}

const report = [
  "# Answer evaluation",
  "",
  `Passed ${passed} of ${questions.length}. Keyword checks do not prove an answer is fully correct; read the answers too.`,
  "",
  "| Q | key | kind | status | result |",
  "| --- | --- | --- | --- | --- |",
  ...rows,
  "",
].join("\n");
writeFileSync("eval/answer_results.md", report);
process.exit(passed === questions.length ? 0 : 1);
