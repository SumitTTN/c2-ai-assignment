import type Database from "better-sqlite3";
import type { Principal } from "../types.js";

const MAX_QUERY_LENGTH = 500;

export type AuditOutcome = "answered" | "refused" | "ok" | "not_found" | "error";

export interface AuditRow {
  ts: string;
  key_id: string;
  team: string;
  tool: string;
  query: string;
  outcome: string;
}

/** Records who asked what. Stores the key id (a hash prefix), never the raw key or document text. */
export class AuditLog {
  constructor(
    private readonly db: Database.Database,
    private readonly now: () => Date = () => new Date(),
  ) {}

  record(principal: Principal, tool: string, query: string, outcome: AuditOutcome): void {
    this.db
      .prepare("INSERT INTO audit_log (ts, key_id, team, tool, query, outcome) VALUES (?, ?, ?, ?, ?, ?)")
      .run(this.now().toISOString(), principal.keyId, principal.team, tool, query.slice(0, MAX_QUERY_LENGTH), outcome);
  }

  recent(limit = 50): AuditRow[] {
    return this.db
      .prepare("SELECT ts, key_id, team, tool, query, outcome FROM audit_log ORDER BY id DESC LIMIT ?")
      .all(limit) as AuditRow[];
  }
}
