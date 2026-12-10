import { readFileSync } from "node:fs";

export interface EvalQuestion {
  id: number;
  team: "hr" | "finance" | "engineering" | "general";
  kind: "answer" | "refuse";
  /**
   * Refusal questions marked "model" match a planted prompt-injection passage on purpose, so the
   * retrieval gate lets them through and the language model has to decline (see answerEval).
   */
  by?: "model";
  question: string;
  doc_id?: string;
  section_id?: string;
  /** Lowercase fragments the answer text must contain. */
  facts?: string[];
  /** Lowercase fragments the answer text must not contain. */
  forbidden?: string[];
}

export function loadQuestions(): EvalQuestion[] {
  return JSON.parse(readFileSync("eval/questions.json", "utf8")) as EvalQuestion[];
}
