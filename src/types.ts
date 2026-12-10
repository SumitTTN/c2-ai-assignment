export type Team = "hr" | "finance" | "engineering" | "general";
export type DocTag = "hr" | "finance" | "engineering" | "all";

export const TEAMS: readonly Team[] = ["hr", "finance", "engineering", "general"];
export const DOC_TAGS: readonly DocTag[] = ["hr", "finance", "engineering", "all"];

/** Who is calling. Built only from a verified API key, never from request content. */
export interface Principal {
  keyId: string;
  team: Team;
}

/** One searchable piece of a document (a subsection). */
export interface Chunk {
  chunkId: string;
  docId: string;
  title: string;
  version: string;
  tag: DocTag;
  /** Human readable heading path, e.g. "Annual Leave > Carry Over". */
  section: string;
  /** URL safe id of the section, e.g. "annual-leave-carry-over". */
  sectionId: string;
  text: string;
}

export interface Passage extends Chunk {
  /** Relevance score in 0..1 from the reranking step. */
  score: number;
}

export interface Citation {
  doc_id: string;
  title: string;
  version: string;
  section: string;
}

export interface AskResult {
  status: "answered" | "refused";
  answer: string;
  citations: Citation[];
}

export const REFUSAL_TEXT = "I don't know. The documents available to you do not answer this question.";
