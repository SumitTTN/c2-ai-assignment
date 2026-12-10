import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/api/app.js";
import { LlmUnavailableError } from "../src/llm/client.js";
import { FakeModel, keyFor, testRuntime } from "./helpers.js";

function setup(model = new FakeModel("Employees get 26 days [1].")) {
  const runtime = testRuntime(model);
  const app = buildApp(runtime);
  return { runtime, app, model, hr: keyFor(runtime, "hr"), general: keyFor(runtime, "general") };
}

test("health needs no key", async () => {
  const { app } = setup();
  const response = await app.inject({ method: "GET", url: "/health" });
  assert.equal(response.statusCode, 200);
});

test("missing, unknown and revoked keys all get the same 401", async () => {
  const { app, runtime } = setup();
  const revoked = runtime.keys.create("hr");
  runtime.keys.revoke(revoked.keyId);

  const attempts = [undefined, "gka_unknown", revoked.rawKey];
  const bodies = new Set<string>();
  for (const key of attempts) {
    const response = await app.inject({
      method: "GET",
      url: "/sources",
      headers: key ? { "x-api-key": key } : {},
    });
    assert.equal(response.statusCode, 401);
    bodies.add(response.body);
  }
  assert.deepEqual([...bodies], ['{"detail":"Unauthorized"}']);
});

test("the key is checked before the body is read", async () => {
  const { app } = setup();
  const response = await app.inject({
    method: "POST",
    url: "/ask",
    headers: { "content-type": "application/json" },
    payload: "{ this is not json",
  });
  assert.equal(response.statusCode, 401);
});

test("POST /ask answers with citations", async () => {
  const { app, hr } = setup();
  const response = await app.inject({
    method: "POST",
    url: "/ask",
    headers: { "x-api-key": hr },
    payload: { question: "How many days of annual leave do employees get?" },
  });
  assert.equal(response.statusCode, 200);
  const body = response.json();
  assert.equal(body.status, "answered");
  assert.equal(body.citations[0].doc_id, "hr-leave-policy");
});

test("POST /ask validates the body", async () => {
  const { app, hr } = setup();
  const response = await app.inject({ method: "POST", url: "/ask", headers: { "x-api-key": hr }, payload: { nope: 1 } });
  assert.equal(response.statusCode, 422);
  assert.deepEqual(response.json(), { detail: "Invalid request" });
});

test("a restricted section and a missing section both return the same 404", async () => {
  const { app, general, hr } = setup();
  const restricted = await app.inject({
    method: "GET",
    url: "/documents/hr-compensation-bands/sections/salary-bands-band-midpoints",
    headers: { "x-api-key": general },
  });
  const missing = await app.inject({
    method: "GET",
    url: "/documents/hr-compensation-bands/sections/not-a-section",
    headers: { "x-api-key": general },
  });
  assert.equal(restricted.statusCode, 404);
  assert.equal(restricted.body, missing.body);
  assert.equal(restricted.body, '{"detail":"Not found"}');

  const allowed = await app.inject({
    method: "GET",
    url: "/documents/hr-compensation-bands/sections/salary-bands-band-midpoints",
    headers: { "x-api-key": hr },
  });
  assert.equal(allowed.statusCode, 200);
  assert.ok(allowed.json().text.includes("92,000"));
});

test("search and sources respect the team of the key", async () => {
  const { app, general, hr } = setup();
  const search = (key: string) =>
    app.inject({ method: "POST", url: "/search", headers: { "x-api-key": key }, payload: { query: "salary midpoint Band C" } });

  assert.ok(JSON.stringify((await search(hr)).json()).includes("92,000"));
  assert.ok(!JSON.stringify((await search(general)).json()).includes("92,000"));

  const sources = await app.inject({ method: "GET", url: "/sources", headers: { "x-api-key": general } });
  const ids = sources.json().sources.map((source: { doc_id: string }) => source.doc_id);
  assert.ok(!ids.includes("hr-compensation-bands"));
});

test("model errors return a generic 502", async () => {
  const { app, hr } = setup(new FakeModel(() => new LlmUnavailableError()));
  const response = await app.inject({
    method: "POST",
    url: "/ask",
    headers: { "x-api-key": hr },
    payload: { question: "How many days of annual leave do employees get?" },
  });
  assert.equal(response.statusCode, 502);
  assert.equal(response.body, '{"detail":"The assistant is unavailable."}');
});

test("the rate limit returns 429", async () => {
  const runtime = testRuntime(new FakeModel(), { GKA_RATE_LIMIT_PER_MIN: "2" });
  const app = buildApp(runtime);
  const key = keyFor(runtime, "hr");
  const call = () => app.inject({ method: "GET", url: "/sources", headers: { "x-api-key": key } });
  assert.equal((await call()).statusCode, 200);
  assert.equal((await call()).statusCode, 200);
  assert.equal((await call()).statusCode, 429);
});

test("requests are written to the audit log without the key", async () => {
  const { app, hr, runtime } = setup();
  await app.inject({
    method: "POST",
    url: "/ask",
    headers: { "x-api-key": hr },
    payload: { question: "How many days of annual leave do employees get?" },
  });
  const [row] = runtime.audit.recent(1);
  assert.equal(row?.tool, "ask");
  assert.equal(row?.team, "hr");
  assert.equal(row?.outcome, "answered");
  assert.ok(!JSON.stringify(row).includes(hr));
});
