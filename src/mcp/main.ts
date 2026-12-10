import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createRuntime } from "../bootstrap.js";
import { loadConfig } from "../config.js";
import { createMcpHttpServer } from "./httpServer.js";
import { createMcpServer } from "./server.js";

// In stdio mode stdout carries protocol messages only, so every log line goes to stderr.
function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const args = process.argv.slice(2);
const transportIndex = args.indexOf("--transport");
const transport = transportIndex >= 0 ? args[transportIndex + 1] : "stdio";

const config = loadConfig();
const runtime = createRuntime(config);

if (transport === "http") {
  const host = process.env.GKA_HOST || "127.0.0.1";
  createMcpHttpServer(runtime).listen(config.mcpPort, host, () => {
    process.stderr.write(`MCP HTTP server on http://${host}:${config.mcpPort}/mcp\n`);
  });
} else if (transport === "stdio") {
  const principal = runtime.keys.authenticate(process.env.GKA_API_KEY);
  if (!principal) fail("GKA_API_KEY is missing, unknown, revoked or expired.");
  await createMcpServer(runtime.service, principal).connect(new StdioServerTransport());
} else {
  fail(`Unknown transport "${transport}". Use stdio or http.`);
}
