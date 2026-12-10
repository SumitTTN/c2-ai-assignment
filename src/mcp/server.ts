import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { NotFoundError, type KnowledgeService } from "../service.js";
import type { Principal } from "../types.js";

function jsonResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

/**
 * Builds an MCP server bound to one caller. No tool takes a team, role or key argument:
 * the caller is fixed by the key that opened the connection.
 */
export function createMcpServer(service: KnowledgeService, principal: Principal): McpServer {
  const server = new McpServer({ name: "guarded-knowledge-assistant", version: "1.0.0" });

  server.registerTool(
    "search_knowledge",
    {
      description: "Search company documents you are allowed to read. Returns the top matching sections with their text.",
      inputSchema: { query: z.string().min(1).max(500).describe("What to look for") },
    },
    async ({ query }) => jsonResult({ results: service.search(principal, query) }),
  );

  server.registerTool(
    "get_document_section",
    {
      description: "Fetch one section of a document by doc_id and section_id (both appear in search results).",
      inputSchema: {
        doc_id: z.string().min(1).max(100),
        section_id: z.string().min(1).max(200),
      },
    },
    async ({ doc_id, section_id }) => {
      try {
        return jsonResult(service.getSection(principal, doc_id, section_id));
      } catch (error) {
        if (error instanceof NotFoundError) {
          return { isError: true, content: [{ type: "text" as const, text: "Not found" }] };
        }
        throw error;
      }
    },
  );

  server.registerTool(
    "list_sources",
    { description: "List the documents and sections you are allowed to read.", inputSchema: {} },
    async () => jsonResult({ sources: service.listSources(principal) }),
  );

  return server;
}
