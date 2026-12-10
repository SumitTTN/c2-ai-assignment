import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { LlmUnavailableError, OpenAiCompatibleModel } from "../src/llm/client.js";

async function withServer(
  handler: (request: { headers: Record<string, unknown>; body: string }) => { status: number; body: string },
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const reply = handler({ headers: req.headers, body });
      res.writeHead(reply.status, { "Content-Type": "application/json" });
      res.end(reply.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`);
  } finally {
    server.close();
  }
}

test("sends the key as a bearer token and returns the reply text", async () => {
  let seenAuth: unknown;
  await withServer(
    ({ headers }) => {
      seenAuth = headers.authorization;
      return { status: 200, body: JSON.stringify({ choices: [{ message: { content: "hello [1]" } }] }) };
    },
    async (baseUrl) => {
      const model = new OpenAiCompatibleModel({ baseUrl, model: "m", apiKey: "secret-value" });
      assert.equal(await model.complete([{ role: "user", content: "hi" }]), "hello [1]");
    },
  );
  assert.equal(seenAuth, "Bearer secret-value");
});

test("provider errors become a generic error without provider text", async () => {
  await withServer(
    () => ({ status: 500, body: JSON.stringify({ error: "provider-internal-detail secret-value" }) }),
    async (baseUrl) => {
      const model = new OpenAiCompatibleModel({ baseUrl, model: "m", apiKey: "secret-value" });
      await assert.rejects(
        () => model.complete([{ role: "user", content: "hi" }]),
        (error: Error) => {
          assert.ok(error instanceof LlmUnavailableError);
          assert.ok(!error.message.includes("provider-internal-detail"));
          assert.ok(!error.message.includes("secret-value"));
          return true;
        },
      );
    },
  );
});

test("an unconfigured model reports unavailable without calling out", async () => {
  const model = new OpenAiCompatibleModel({ baseUrl: "", model: "", apiKey: "" });
  await assert.rejects(() => model.complete([{ role: "user", content: "hi" }]), LlmUnavailableError);
});

test("a reply with no content is treated as a failure", async () => {
  await withServer(
    () => ({ status: 200, body: JSON.stringify({ choices: [] }) }),
    async (baseUrl) => {
      const model = new OpenAiCompatibleModel({ baseUrl, model: "m", apiKey: "k" });
      await assert.rejects(() => model.complete([{ role: "user", content: "hi" }]), LlmUnavailableError);
    },
  );
});
