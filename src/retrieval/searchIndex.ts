import Database from "better-sqlite3";
import type { Chunk, DocTag, Passage } from "../types.js";
import { cosine, HashingEmbedder, type Embedder } from "./embedder.js";
import { reciprocalRankFusion } from "./fusion.js";
import { queryTerms, termSet } from "./text.js";

const CANDIDATES = 20;
const UNKNOWN_TERM_WEIGHT = 1;
/** A matched term that appears in at most this many readable sections counts as distinctive. */
const DISTINCTIVE_MAX_DF = 2;

export interface SourceSummary {
  doc_id: string;
  title: string;
  version: string;
  sections: { section_id: string; section: string }[];
}

interface Entry {
  chunk: Chunk;
  vector: Float32Array;
  terms: Set<string>;
}

/**
 * In-memory hybrid index. Every public method takes the set of document tags the
 * caller may read, and applies it inside each retrieval step (SQL for keywords,
 * before scoring for vectors) rather than after the fact.
 */
export class SearchIndex {
  private readonly db: Database.Database;
  private readonly entries = new Map<string, Entry>();
  private readonly dfCache = new Map<string, { documents: number; df: Map<string, number> }>();

  constructor(
    chunks: Chunk[],
    private readonly embedder: Embedder = new HashingEmbedder(),
  ) {
    this.db = new Database(":memory:");
    this.db.exec(
      `CREATE VIRTUAL TABLE chunk_fts USING fts5(
         heading, body, tag UNINDEXED, chunk_id UNINDEXED,
         tokenize = 'porter unicode61'
       )`,
    );
    const insert = this.db.prepare("INSERT INTO chunk_fts (heading, body, tag, chunk_id) VALUES (?, ?, ?, ?)");

    for (const chunk of chunks) {
      const heading = `${chunk.title} ${chunk.section}`;
      insert.run(heading, chunk.text, chunk.tag, chunk.chunkId);
      this.entries.set(chunk.chunkId, {
        chunk,
        vector: embedder.embed(`${heading} ${chunk.text}`),
        terms: termSet(`${heading} ${chunk.text}`),
      });
    }
  }

  get size(): number {
    return this.entries.size;
  }

  search(query: string, allowedTags: readonly DocTag[], limit = 5): Passage[] {
    const terms = queryTerms(query);
    if (terms.raw.length === 0 || allowedTags.length === 0) return [];

    const keywordRanking = this.keywordSearch(terms.raw, allowedTags);
    const vectorRanking = this.vectorSearch(query, allowedTags);
    const fused = reciprocalRankFusion([keywordRanking.ids, vectorRanking.ids]);

    const { documents, df } = this.statsFor(allowedTags);
    const idf = (term: string): number => {
      const count = df.get(term) ?? 0;
      // A word that appears nowhere in the readable documents (like "minimum") is usually filler
      // in the question, so it gets a fixed modest weight instead of the largest IDF.
      if (count === 0) return UNKNOWN_TERM_WEIGHT;
      return Math.log(1 + (documents - count + 0.5) / (count + 0.5));
    };
    const totalWeight = terms.stems.reduce((sum, term) => sum + idf(term), 0);

    const candidates = [...fused.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, CANDIDATES)
      .map(([chunkId]) => this.entries.get(chunkId))
      .filter((entry): entry is Entry => entry !== undefined)
      // Defence in depth: never let a chunk outside the allowed set past this point.
      .filter((entry) => allowedTags.includes(entry.chunk.tag));

    const ranked = candidates.map((entry) => {
      const matchedTerms = terms.stems.filter((term) => entry.terms.has(term));
      const matched = matchedTerms.reduce((sum, term) => sum + idf(term), 0);
      let coverage = totalWeight > 0 ? matched / totalWeight : 0;
      // Matching only common words ("days", "year") is weak evidence, so halve the score.
      if (!matchedTerms.some((term) => (df.get(term) ?? 0) <= DISTINCTIVE_MAX_DF)) coverage *= 0.5;
      const similarity = vectorRanking.scores.get(entry.chunk.chunkId) ?? 0;
      return { entry, coverage, order: coverage + 0.3 * similarity };
    });

    ranked.sort((a, b) => b.order - a.order);
    return ranked.slice(0, limit).map(({ entry, coverage }) => ({ ...entry.chunk, score: coverage }));
  }

  getSection(docId: string, sectionId: string, allowedTags: readonly DocTag[]): Chunk | undefined {
    const entry = this.entries.get(`${docId}#${sectionId}`);
    if (!entry || !allowedTags.includes(entry.chunk.tag)) return undefined;
    return entry.chunk;
  }

  listSources(allowedTags: readonly DocTag[]): SourceSummary[] {
    const documents = new Map<string, SourceSummary>();
    for (const { chunk } of this.entries.values()) {
      if (!allowedTags.includes(chunk.tag)) continue;
      let summary = documents.get(chunk.docId);
      if (!summary) {
        summary = { doc_id: chunk.docId, title: chunk.title, version: chunk.version, sections: [] };
        documents.set(chunk.docId, summary);
      }
      summary.sections.push({ section_id: chunk.sectionId, section: chunk.section });
    }
    return [...documents.values()].sort((a, b) => a.doc_id.localeCompare(b.doc_id));
  }

  private keywordSearch(rawTerms: string[], allowedTags: readonly DocTag[]): { ids: string[] } {
    const match = rawTerms.map((term) => `"${term}"`).join(" OR ");
    const placeholders = allowedTags.map(() => "?").join(", ");
    const rows = this.db
      .prepare(
        `SELECT chunk_id FROM chunk_fts
         WHERE chunk_fts MATCH ? AND tag IN (${placeholders})
         ORDER BY bm25(chunk_fts, 3.0, 1.0)
         LIMIT ${CANDIDATES}`,
      )
      .all(match, ...allowedTags) as { chunk_id: string }[];
    return { ids: rows.map((row) => row.chunk_id) };
  }

  private vectorSearch(query: string, allowedTags: readonly DocTag[]): { ids: string[]; scores: Map<string, number> } {
    const queryVector = this.embedder.embed(query);
    const scores = new Map<string, number>();
    for (const [chunkId, entry] of this.entries) {
      if (!allowedTags.includes(entry.chunk.tag)) continue; // filter before scoring
      scores.set(chunkId, cosine(queryVector, entry.vector));
    }
    const ids = [...scores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, CANDIDATES)
      .map(([chunkId]) => chunkId);
    return { ids, scores };
  }

  /** Document frequencies computed over readable chunks only, so hidden text cannot shift scores. */
  private statsFor(allowedTags: readonly DocTag[]): { documents: number; df: Map<string, number> } {
    const key = [...allowedTags].sort().join(",");
    const cached = this.dfCache.get(key);
    if (cached) return cached;

    const df = new Map<string, number>();
    let documents = 0;
    for (const entry of this.entries.values()) {
      if (!allowedTags.includes(entry.chunk.tag)) continue;
      documents += 1;
      for (const term of entry.terms) df.set(term, (df.get(term) ?? 0) + 1);
    }
    const stats = { documents, df };
    this.dfCache.set(key, stats);
    return stats;
  }
}
