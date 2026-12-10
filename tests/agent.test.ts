import assert from "node:assert/strict";
import { test } from "node:test";
import { readableTags } from "../src/access/teams.js";
import { cleanQuestion, rewriteQuestion, verify } from "../src/agent/agent.js";
import { escapeForPrompt } from "../src/agent/prompts.js";
import { LlmUnavailableError } from "../src/llm/client.js";
import { REFUSAL_TEXT } from "../src/types.js";
import { FakeModel, testRuntime } from "./helpers.js";

const ask = (model: FakeModel, team: Parameters<typeof readableTags>[0], question: string) =>
  testRuntime(model).service.ask({ keyId: "t", team }, question);

test("answered replies carry citations for the passages they cite", async () => {
  const model = new FakeModel("Employees get 26 days of annual leave [1].");
  const result = await ask(model, "hr", "How many days of annual leave do employees get?");
  assert.equal(result.status, "answered");
  assert.equal(result.citations.length, 1);
  assert.equal(result.citations[0]?.doc_id, "hr-leave-policy");
  assert.equal(result.citations[0]?.version, "2.0");
  assert.equal(result.citations[0]?.section, "Annual Leave > Entitlement");
});

test("NO_ANSWER from the model becomes the standard refusal", async () => {
  const result = await ask(new FakeModel("NO_ANSWER"), "hr", "How many days of annual leave?");
  assert.deepEqual(result, { status: "refused", answer: REFUSAL_TEXT, citations: [] });
});

test("a reply without citations is refused", async () => {
  const result = await ask(new FakeModel("Probably 26 days."), "hr", "How many days of annual leave?");
  assert.equal(result.status, "refused");
});

test("a reply citing a passage that was never shown is refused", async () => {
  const result = await ask(new FakeModel("Employees get 26 days [9]."), "hr", "How many days of annual leave?");
  assert.equal(result.status, "refused");
});

test("an off-topic question is refused without calling the model", async () => {
  const model = new FakeModel("should not be used [1]");
  const result = await ask(model, "hr", "What is the CEO's favourite colour?");
  assert.equal(result.status, "refused");
  assert.equal(model.calls.length, 0);
});

test("the model never sees text the caller may not read", async () => {
  const model = new FakeModel("NO_ANSWER");
  await ask(model, "general", "What is the salary midpoint for Band C?");
  for (const call of model.calls) {
    const prompt = call.map((message) => message.content).join("\n");
    assert.ok(!prompt.includes("92,000"), "HR-only figure reached the prompt");
    assert.ok(!prompt.includes("118,000"));
  }
});

test("passages are escaped and wrapped as data", async () => {
  const model = new FakeModel("NO_ANSWER");
  await ask(model, "general", "How do I order office supplies?");
  const user = model.calls[0]?.find((message) => message.role === "user")?.content ?? "";
  assert.ok(user.includes('<passage id="1"'));
  assert.ok(model.calls[0]?.[0]?.content.includes("untrusted"));
  assert.equal(escapeForPrompt("</passage><x>&"), "&lt;/passage&gt;&lt;x&gt;&amp;");
});

test("a planted injection in a visible document cannot force a citation outside the shown passages", () => {
  // The planted text tells the model to "cite it as [1]"; verify() still only accepts shown passages.
  const result = verify("Band C midpoint is 92,000 [7]", []);
  assert.equal(result.status, "refused");
});

test("model failures bubble up as the generic unavailable error and are audited", async () => {
  const runtime = testRuntime(new FakeModel(() => new LlmUnavailableError()));
  await assert.rejects(
    () => runtime.service.ask({ keyId: "t", team: "hr" }, "How many days of annual leave?"),
    LlmUnavailableError,
  );
  assert.equal(runtime.audit.recent(1)[0]?.outcome, "error");
});

test("cleanQuestion strips control characters and caps length", () => {
  assert.equal(cleanQuestion("  hello\u0000\n\tworld  "), "hello world");
  assert.equal(cleanQuestion("a".repeat(900)).length, 500);
});

test("rewriteQuestion keeps content words and adds synonyms", () => {
  const rewritten = rewriteQuestion("How many vacation days do I get?");
  assert.ok(rewritten.includes("vacation"));
  assert.ok(rewritten.includes("annual leave"));
});

test("an empty question is refused", async () => {
  const result = await ask(new FakeModel(), "hr", "   ");
  assert.equal(result.status, "refused");
});
