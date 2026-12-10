import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpHttpServer } from "../src/mcp/httpServer.js";
import { createMcpServer } from "../src/mcp/server.js";
import type { Team } from "../src/types.js";
import { testRuntime } from "./helpers.js";

async function connect(team: Team) {
  const runtime = testRuntime();
  const server = createMcpServer(runtime.service, { keyId: "mcp-test", team });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

function textOf(result: unknown): string {
  const content = (result as { content: { type: string; text: string }[] }).content;
  return content.map((part) => part.text).join("\n");
}

test("the three tools exist and none takes a team, role or key argument", async () => {
  const client = await connect("hr");
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ["get_document_section", "list_sources", "search_knowledge"]);
  for (const tool of tools) {
    const properties = Object.keys(tool.inputSchema.properties ?? {});
    for (const forbidden of ["team", "role", "key", "api_key"]) {
      assert.ok(!properties.includes(forbidden), `${tool.name} accepts "${forbidden}"`);
    }
  }
});

test("search_knowledge follows the caller's team", async () => {
  const hr = await connect("hr");
  const general = await connect("general");
  const args = { name: "search_knowledge", arguments: { query: "salary midpoint Band C" } };
  assert.ok(textOf(await hr.callTool(args)).includes("92,000"));
  assert.ok(!textOf(await general.callTool(args)).includes("92,000"));
});

test("get_document_section returns a section or a uniform not-found error", async () => {
  const hr = await connect("hr");
  const general = await connect("general");
  const call = (client: Client, docId: string, sectionId: string) =>
    client.callTool({ name: "get_document_section", arguments: { doc_id: docId, section_id: sectionId } });

  const ok = await call(hr, "hr-compensation-bands", "salary-bands-band-midpoints");
  assert.ok(textOf(ok).includes("92,000"));

  const restricted = await call(general, "hr-compensation-bands", "salary-bands-band-midpoints");
  const missing = await call(general, "hr-compensation-bands", "nothing-here");
  assert.equal(restricted.isError, true);
  assert.equal(textOf(restricted), textOf(missing));
});

test("list_sources only lists readable documents", async () => {
  const general = await connect("general");
  const text = textOf(await general.callTool({ name: "list_sources", arguments: {} }));
  assert.ok(text.includes("general-company-handbook"));
  assert.ok(!text.includes("hr-leave-policy"));
});

test("HTTP transport uses the key of the request", async () => {
  const runtime = testRuntime();
  const hrKey = runtime.keys.create("hr").rawKey;
  const generalKey = runtime.keys.create("general").rawKey;
  const server = createMcpHttpServer(runtime);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`);

  try {
    const unauthorised = await fetch(url, { method: "POST", body: "{}" });
    assert.equal(unauthorised.status, 401);
    assert.equal(await unauthorised.text(), '{"detail":"Unauthorized"}');

    for (const [key, expectFigure] of [[hrKey, true], [generalKey, false]] as const) {
      const client = new Client({ name: "http-test", version: "1" });
      await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { "x-api-key": key } } }));
      const result = await client.callTool({ name: "search_knowledge", arguments: { query: "salary midpoint Band C" } });
      assert.equal(textOf(result).includes("92,000"), expectFigure);
      await client.close();
    }
  } finally {
    server.close();
  }
});
