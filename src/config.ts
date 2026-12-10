export interface Config {
  docsDir: string;
  dbPath: string;
  apiPort: number;
  mcpPort: number;
  /** Minimum reranker score (0..1) the best passage needs before we try to answer. */
  minScore: number;
  rateLimitPerMinute: number;
  /** Heading level used to split documents (3 = subsections). */
  splitLevel: 2 | 3;
  llm: { baseUrl: string; model: string; apiKey: string };
}

function intFromEnv(name: string, fallback: number, env: NodeJS.ProcessEnv): number {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number`);
  }
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    docsDir: env.GKA_DOCS_DIR || "data/documents",
    dbPath: env.GKA_DB_PATH || "data/gka.db",
    apiPort: intFromEnv("GKA_PORT", 8000, env),
    mcpPort: intFromEnv("GKA_MCP_PORT", 8001, env),
    minScore: intFromEnv("GKA_MIN_SCORE", 0.4, env),
    rateLimitPerMinute: intFromEnv("GKA_RATE_LIMIT_PER_MIN", 30, env),
    splitLevel: 3,
    llm: {
      baseUrl: env.GKA_LLM_BASE_URL || "",
      model: env.GKA_LLM_MODEL || "",
      apiKey: env.GKA_LLM_API_KEY || "",
    },
  };
}
