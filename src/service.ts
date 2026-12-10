import { readableTags } from "./access/teams.js";
import type { QaAgent } from "./agent/agent.js";
import { cleanQuestion } from "./agent/agent.js";
import type { AuditLog } from "./audit/auditLog.js";
import type { SearchIndex, SourceSummary } from "./retrieval/searchIndex.js";
import type { AskResult, Principal } from "./types.js";

export class NotFoundError extends Error {
  constructor() {
    super("Not found");
  }
}

export interface SearchHit {
  doc_id: string;
  title: string;
  version: string;
  section_id: string;
  section: string;
  text: string;
  score: number;
}

export interface SectionView {
  doc_id: string;
  title: string;
  version: string;
  section_id: string;
  section: string;
  text: string;
}

/**
 * The one place both front doors (HTTP and MCP) go through. It turns the caller's team into
 * readable tags, calls the index or agent, and writes the audit entry.
 */
export class KnowledgeService {
  constructor(
    private readonly index: SearchIndex,
    private readonly agent: QaAgent,
    private readonly audit: AuditLog,
  ) {}

  async ask(principal: Principal, question: string): Promise<AskResult> {
    try {
      const result = await this.agent.ask(question, readableTags(principal.team));
      this.audit.record(principal, "ask", question, result.status);
      return result;
    } catch (error) {
      this.audit.record(principal, "ask", question, "error");
      throw error;
    }
  }

  search(principal: Principal, query: string): SearchHit[] {
    const cleaned = cleanQuestion(query);
    const hits = this.index.search(cleaned, readableTags(principal.team), 5).map((passage) => ({
      doc_id: passage.docId,
      title: passage.title,
      version: passage.version,
      section_id: passage.sectionId,
      section: passage.section,
      text: passage.text,
      score: Number(passage.score.toFixed(3)),
    }));
    this.audit.record(principal, "search", cleaned, "ok");
    return hits;
  }

  getSection(principal: Principal, docId: string, sectionId: string): SectionView {
    const chunk = this.index.getSection(docId, sectionId, readableTags(principal.team));
    this.audit.record(principal, "get_section", `${docId}/${sectionId}`, chunk ? "ok" : "not_found");
    // Restricted and nonexistent look identical to the caller.
    if (!chunk) throw new NotFoundError();
    return {
      doc_id: chunk.docId,
      title: chunk.title,
      version: chunk.version,
      section_id: chunk.sectionId,
      section: chunk.section,
      text: chunk.text,
    };
  }

  listSources(principal: Principal): SourceSummary[] {
    const sources = this.index.listSources(readableTags(principal.team));
    this.audit.record(principal, "list_sources", "", "ok");
    return sources;
  }
}
