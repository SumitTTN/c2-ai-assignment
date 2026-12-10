import type Database from "better-sqlite3";
import { openAccessDatabase } from "./access/database.js";
import { ApiKeyStore } from "./access/apiKeys.js";
import { QaAgent } from "./agent/agent.js";
import { AuditLog } from "./audit/auditLog.js";
import type { Config } from "./config.js";
import { loadDocuments } from "./ingest/loader.js";
import { OpenAiCompatibleModel, type ChatModel } from "./llm/client.js";
import { SearchIndex } from "./retrieval/searchIndex.js";
import type { Embedder } from "./retrieval/embedder.js";
import { KnowledgeService } from "./service.js";

export interface Runtime {
  config: Config;
  db: Database.Database;
  index: SearchIndex;
  keys: ApiKeyStore;
  audit: AuditLog;
  service: KnowledgeService;
}

/** Wires everything together. Tests pass a fake `model` and an in-memory `dbPath`. */
export function createRuntime(config: Config, overrides: { model?: ChatModel; embedder?: Embedder } = {}): Runtime {
  const db = openAccessDatabase(config.dbPath);
  const chunks = loadDocuments(config.docsDir, config.splitLevel).flatMap((document) => document.chunks);
  const index = new SearchIndex(chunks, overrides.embedder);
  const model = overrides.model ?? new OpenAiCompatibleModel(config.llm);
  const agent = new QaAgent(index, model, { minScore: config.minScore });
  const keys = new ApiKeyStore(db);
  const audit = new AuditLog(db);
  return { config, db, index, keys, audit, service: new KnowledgeService(index, agent, audit) };
}
