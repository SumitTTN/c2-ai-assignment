import type { ChatModel } from "../llm/client.js";
import type { SearchIndex } from "../retrieval/searchIndex.js";
import { queryTerms } from "../retrieval/text.js";
import { REFUSAL_TEXT, type AskResult, type Citation, type DocTag, type Passage } from "../types.js";
import { buildMessages, NO_ANSWER_TOKEN } from "./prompts.js";

const MAX_QUESTION_LENGTH = 500;
const TOP_K = 5;

/** Words people use that documents usually spell differently. Used only by the one retry. */
const SYNONYMS: Record<string, string> = {
  vacation: "annual leave",
  holiday: "leave",
  holidays: "leave",
  wfh: "remote work",
  salary: "pay",
  reimburse: "expense reimbursement",
  buy: "purchase",
  laptop: "equipment",
  oncall: "on-call",
  pager: "on-call",
  sick: "sick leave",
  doctor: "medical",
  note: "certificate",
  supplier: "vendor",
  suppliers: "vendor",
};

export interface AgentOptions {
  minScore: number;
}

/** Cleans a question: strips control characters, collapses spaces, caps the length. */
export function cleanQuestion(question: string): string {
  return question
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_QUESTION_LENGTH);
}

/** Deterministic rewrite for the single retry: keep content words and add plain-language synonyms. */
export function rewriteQuestion(question: string): string {
  const words = queryTerms(question).raw;
  const extra = words.map((word) => SYNONYMS[word]).filter((value): value is string => value !== undefined);
  return [...words, ...extra].join(" ");
}

/**
 * route -> retrieve -> grade -> (rewrite -> retrieve -> grade) -> generate -> verify.
 * The access filter (`allowedTags`) goes straight into retrieval, so the model only ever
 * sees passages the caller may read.
 */
export class QaAgent {
  constructor(
    private readonly index: SearchIndex,
    private readonly model: ChatModel,
    private readonly options: AgentOptions,
  ) {}

  async ask(rawQuestion: string, allowedTags: readonly DocTag[]): Promise<AskResult> {
    const question = cleanQuestion(rawQuestion);
    if (question === "") return refusal();

    let passages = this.index.search(question, allowedTags, TOP_K);
    if (!this.isRelevant(passages)) {
      const rewritten = rewriteQuestion(question);
      passages = rewritten === "" ? [] : this.index.search(rewritten, allowedTags, TOP_K);
      if (!this.isRelevant(passages)) return refusal();
    }

    const reply = (await this.model.complete(buildMessages(question, passages))).trim();
    return verify(reply, passages);
  }

  private isRelevant(passages: Passage[]): boolean {
    return (passages[0]?.score ?? 0) >= this.options.minScore;
  }
}

function refusal(): AskResult {
  return { status: "refused", answer: REFUSAL_TEXT, citations: [] };
}

/** Accepts an answer only when it cites at least one passage and cites only passages that were shown. */
export function verify(reply: string, passages: Passage[]): AskResult {
  if (reply.includes(NO_ANSWER_TOKEN)) return refusal();

  const cited = [...reply.matchAll(/\[(\d+)\]/g)].map((match) => Number(match[1]));
  if (cited.length === 0 || cited.some((number) => number < 1 || number > passages.length)) return refusal();

  const citations: Citation[] = [];
  for (const number of [...new Set(cited)].sort((a, b) => a - b)) {
    const passage = passages[number - 1]!;
    citations.push({
      doc_id: passage.docId,
      title: passage.title,
      version: passage.version,
      section: passage.section,
    });
  }
  return { status: "answered", answer: reply, citations };
}
