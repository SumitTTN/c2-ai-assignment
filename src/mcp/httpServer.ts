import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { RateLimiter } from "../access/rateLimiter.js";
import type { Runtime } from "../bootstrap.js";
import { createMcpServer } from "./server.js";

const MAX_BODY_BYTES = 64 * 1024;

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new Error("body too large");
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/**
 * Streamable HTTP transport, stateless: each POST gets its own server bound to the caller
 * of that request. The key comes from the `X-API-Key` header; the server's environment is ignored.
 */
export function createMcpHttpServer(runtime: Runtime): Server {
  const limiter = new RateLimiter(runtime.config.rateLimitPerMinute);

  return createServer((req, res) => {
    void (async () => {
      if (req.url !== "/mcp") return sendJson(res, 404, { detail: "Not found" });

      const header = req.headers["x-api-key"];
      const principal = runtime.keys.authenticate(typeof header === "string" ? header : undefined);
      if (!principal) return sendJson(res, 401, { detail: "Unauthorized" });
      if (!limiter.allow(principal.keyId)) return sendJson(res, 429, { detail: "Too many requests" });
      if (req.method !== "POST") return sendJson(res, 405, { detail: "Method not allowed" });

      try {
        const body = await readBody(req);
        const server = createMcpServer(runtime.service, principal);
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
        res.on("close", () => {
          void transport.close();
          void server.close();
        });
        await server.connect(transport);
        await transport.handleRequest(req, res, body);
      } catch {
        if (!res.headersSent) sendJson(res, 400, { detail: "Invalid request" });
      }
    })();
  });
}
