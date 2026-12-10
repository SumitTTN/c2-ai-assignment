# Guarded Knowledge Assistant

Employees ask questions about company documents and get an answer with a citation (document title, version and section). What a person can read depends on their API key: HR, finance, engineering or general. Anything the key cannot see is treated exactly like something that does not exist. When the documents do not support an answer, the assistant says "I don't know".

One TypeScript codebase, two front doors:

- **HTTP API** (Fastify): `POST /ask` plus a few supporting routes.
- **MCP server**: the tools `search_knowledge`, `get_document_section` and `list_sources`, over stdio (Claude Desktop) or streamable HTTP.

The sample company is a made-up one called Orbit Labs.

## How it works

```mermaid
flowchart TD
    Q([Question + API key]) --> AUTH{Key valid,<br/>not revoked or expired?}
    AUTH -- no --> R401[401 Unauthorized<br/>same body for every failure]
    AUTH -- yes --> LIMIT{Under the<br/>rate limit?}
    LIMIT -- no --> R429[429 Too many requests]
    LIMIT -- yes --> TAGS[Key gives the team,<br/>the team gives the readable doc tags]

    subgraph AGENT[Agent: a small explicit state machine]
        direction TB
        ROUTE[route<br/>clean the question] --> RETRIEVE
        RETRIEVE[retrieve<br/>top 5 passages] --> GRADE{best score<br/>>= GKA_MIN_SCORE?}
        GRADE -- yes --> GENERATE[generate<br/>answer from passages only,<br/>cite as 1, 2, ...]
        GRADE -- "no, first try" --> REWRITE[rewrite once<br/>keywords + synonyms] --> RETRIEVE
        GRADE -- "no, second try" --> REFUSE
        GENERATE --> VERIFY{cites at least one passage<br/>and only shown passages?}
        VERIFY -- yes --> DONE([answered + citations])
        VERIFY -- "no, or NO_ANSWER" --> REFUSE([I don't know])
    end

    TAGS --> ROUTE

    subgraph SEARCH[Retrieval, tag filter applied inside every step]
        direction LR
        FTS[SQLite FTS5<br/>BM25 keywords] --> RRF
        VEC[hashed word + trigram vectors<br/>cosine similarity] --> RRF
        RRF[reciprocal rank fusion<br/>top 20] --> RERANK[coverage rerank<br/>IDF weighted, top 5]
    end

    RETRIEVE -.-> SEARCH
    DONE --> AUDIT[(audit log)]
    REFUSE --> AUDIT
```

**Access control is enforced in code, not in the prompt.** The team comes only from the API key. The readable document tags go into the search layer, which filters in SQL for the keyword index and before scoring for the vector index. Document frequencies used for scoring are also computed over readable sections only. The model never sees a passage the caller cannot read, so no wording of a question can make it reveal one. A last check inside retrieval drops any chunk outside the allowed set.

| Key team      | Can read                                      |
| ------------- | --------------------------------------------- |
| `hr`          | HR documents and shared (`all`) documents     |
| `finance`     | Finance documents and shared documents        |
| `engineering` | Engineering documents and shared documents    |
| `general`     | Shared documents only                         |

Rules that hold everywhere (API and MCP):

- A missing, unknown, revoked and expired key all get the same `401 {"detail":"Unauthorized"}`. The key is checked before the request body is read.
- A restricted section and a nonexistent one both get `404 {"detail":"Not found"}`.
- Keys look like `gka_...`, are random, and only their SHA-256 hash is stored. A raw key is shown once. Keys can have an expiry (`--days`) and can be revoked.
- Each key is limited to `GKA_RATE_LIMIT_PER_MIN` requests per minute (default 30), then `429`.
- The audit log records time, key id (a hash prefix, never the key), team, tool, query (cut to 500 characters) and outcome. It never stores raw keys or document text.
- Model errors return a generic `502 {"detail":"The assistant is unavailable."}`. Provider messages are never passed on.
- MCP tools take no team, role or key argument. Over HTTP the key of the request is used and the server's own environment is ignored.

## Run it with Docker

You need Docker and an OpenAI-compatible model endpoint (OpenRouter, OpenAI, NVIDIA, and so on).

```bash
cp .env.example .env        # then fill in GKA_LLM_BASE_URL, GKA_LLM_MODEL, GKA_LLM_API_KEY
docker compose up --build
```

The API is on `http://127.0.0.1:8000` and the MCP HTTP server on `http://127.0.0.1:8001/mcp`. Both are bound to localhost only.

Create a key per team inside the running container. The key is printed once:

```bash
docker compose exec api node dist/scripts/createApiKey.js --team hr
docker compose exec api node dist/scripts/createApiKey.js --team finance --days 90
docker compose exec api node dist/scripts/createApiKey.js --team engineering
docker compose exec api node dist/scripts/createApiKey.js --team general
# revoke: ... createApiKey.js --revoke <key id>
```

Keep keys out of chat, screenshots and git. Keys and the audit log live in the `gka-db` volume.

### Ask a question

```bash
curl -s http://127.0.0.1:8000/ask \
  -H "X-API-Key: $HR_KEY" -H "Content-Type: application/json" \
  -d '{"question": "How many days of annual leave do employees get?"}'
```

```json
{
  "status": "answered",
  "answer": "Full-time employees get 26 days of annual leave per year [1].",
  "citations": [
    { "doc_id": "hr-leave-policy", "title": "Leave Policy", "version": "2.0", "section": "Annual Leave > Entitlement" }
  ]
}
```

`status` is `answered` or `refused`. A refused answer has no citations.

| Route                                        | Purpose                                              |
| -------------------------------------------- | ---------------------------------------------------- |
| `POST /ask`                                  | Answer with citations, or "I don't know"             |
| `POST /search`                               | Top 5 matching sections the key may read             |
| `GET /sources`                               | Documents and section ids the key may read           |
| `GET /documents/{doc_id}/sections/{section}` | One section by its section id, or the uniform 404    |
| `GET /health`                                | No key needed                                        |

## Use it from Claude Desktop (MCP over stdio)

This runs on your machine, not in Docker. Create a key first (see "Run locally"), then add this to the Claude Desktop config and restart it:

```json
{
  "mcpServers": {
    "guarded-knowledge-assistant": {
      "command": "npx",
      "args": ["tsx", "C:\\path\\to\\c2-ai-assignment\\src\\mcp\\main.ts"],
      "env": {
        "GKA_API_KEY": "<the key for the team you want to test>",
        "GKA_DOCS_DIR": "C:\\path\\to\\c2-ai-assignment\\data\\documents",
        "GKA_DB_PATH": "C:\\path\\to\\c2-ai-assignment\\data\\gka.db"
      }
    }
  }
}
```

The two paths are needed because Claude Desktop does not start the server inside the project folder. Change the key to switch teams. In stdio mode the server writes nothing to stdout except protocol messages.

## Run locally (without Docker)

Needs Node 20.19 or newer.

```bash
npm ci
# The three model variables are read from the environment (not from .env):
#   PowerShell:  $env:GKA_LLM_BASE_URL = "..."; $env:GKA_LLM_MODEL = "..."; $env:GKA_LLM_API_KEY = "..."
#   bash:        export GKA_LLM_BASE_URL=... GKA_LLM_MODEL=... GKA_LLM_API_KEY=...
npm run create-key -- --team hr
npm run start:api                          # http://127.0.0.1:8000
npm run start:mcp                          # stdio (needs GKA_API_KEY); or: npm run start:mcp -- --transport http
npm run ask -- "Who must approve a 7,500 USD purchase?" --team finance
```

`npm run ask` is a local shortcut that asks as a team without a key. It opens no network port.

## Evaluation

Both evaluations use the 40 questions in `eval/questions.json` (30 answerable, 10 that must be refused), each asked with the key the question names.

```bash
npm run eval:retrieval    # no model needed; writes eval/retrieval_results.md
npm run eval:answers      # needs the GKA_LLM_* variables; writes eval/answer_results.md
```

**Retrieval** (`eval/retrieval_results.md`): hit means the expected section is among the top results.

| Chunk size                          | hit@1       | hit@5        |
| ----------------------------------- | ----------- | ------------ |
| Subsections (split level 3, in use) | 26/30 (87%) | 30/30 (100%) |
| Chapters (split level 2)            | 28/30 (93%) | 30/30 (100%) |

On this small set the two sizes are close, and chapters even win on hit@1. Subsections are still used because they give more precise citations and keep the text sent to the model short; a larger corpus with long chapters would widen the gap, so re-run the evaluation when the documents change.

**Leak check:** every question was asked with every key (160 searches per chunk size). Results from a team the key cannot see: **0**.

**Refusal gate:** all 30 answerable questions pass the gate (lowest top score 0.42). The gate catches the questions that share no real words with the visible documents (5 of 9 refusal questions). The others share a common word with a visible section, so retrieval cannot tell they are off-topic, and the model (`NO_ANSWER`) plus the citation check decide. One refusal question deliberately matches a planted prompt-injection passage. The answer evaluation covers this.

**Answers** (`eval/answer_results.md`): each answer is checked for key facts, for a citation of the expected document, and for forbidden text. Refusal questions must get the standard refusal. Keyword checks do not prove an answer is fully correct, so read the answers too. This run needs a real model; it was **not run** while this repository was built (no model key was available), so there is no `answer_results.md` yet.

## Tests

```bash
npm test          # 53 tests: ingest, retrieval, access, audit, llm, agent, API, MCP
npm run typecheck
```

The tests use a fake language model and need no network. The API tests use Fastify's `inject`. The MCP tests use the official SDK client over an in-memory transport and over real HTTP. The LLM client tests talk to a local stub server.

## Design notes

- **Documents** are Markdown files with front matter (`doc_id`, `title`, `team`, `date`, `version`), split at headings into sections. Each section has a URL-safe id such as `annual-leave-entitlement`. When two files share a `doc_id` only the highest version is kept (see `hr-leave-policy-v1.md`), so an old policy can never be cited.
- **Hybrid search** merges keyword (SQLite FTS5 BM25) and vector results with reciprocal rank fusion, then reranks the top 20 by how much of the question (IDF weighted) a section covers. A question word found nowhere in the readable documents gets a fixed small weight, and a match on only very common words is halved.
- **Prompt injection:** passages are XML-escaped and wrapped as data, the system prompt says to ignore instructions inside them, and an answer is accepted only if it cites at least one passage that was actually shown. `data/documents/general-company-handbook.md` contains a planted injection to test this.
- **Model:** only the generate step calls an external model, through any OpenAI-compatible endpoint (`fetch`, no SDK). Nothing is downloaded at start.

## Project layout

```
src/ingest/      front matter, heading splitter, loader (drops old versions)
src/retrieval/   text helpers, hashing embedder, FTS5 + vector index, fusion, rerank
src/access/      teams, API keys (hash, expiry, revoke), rate limiter, key/audit database
src/agent/       agent state machine and prompts
src/llm/         OpenAI-compatible client (key never logged, errors are generic)
src/audit/       audit log
src/service.ts   shared logic used by both the API and the MCP server
src/api/         Fastify app
src/mcp/         MCP server (stdio and HTTP)
scripts/         createApiKey, ask, runTests
eval/            questions, retrieval and answer evaluations
tests/           node:test suites
data/documents/  the sample documents
```

## Limitations

- The default embedder is a dependency-free hashing embedder (word and character-trigram features). It handles word forms but not true synonyms. The `Embedder` interface in `src/retrieval/embedder.ts` lets you plug in a neural model, which would also give a better refusal gate (a cross-encoder reranker is the natural next step).
- Paraphrase questions with no shared words (for example "which months are promotions decided in") can rank the right section second or third.
- The refusal threshold (`GKA_MIN_SCORE`) was calibrated on the sample documents. Re-check it with `npm run eval:retrieval` if the documents change a lot.
- The answer evaluation depends on the model you configure and has not been run yet.
- The rate limiter is in memory, so it is per process and resets on restart.
- Retrieval is loaded once at start. Restart the service after changing documents.
