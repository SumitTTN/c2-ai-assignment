import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiKeyStore, hashKey } from "../src/access/apiKeys.js";
import { openAccessDatabase } from "../src/access/database.js";
import { RateLimiter } from "../src/access/rateLimiter.js";
import { readableTags } from "../src/access/teams.js";
import { AuditLog } from "../src/audit/auditLog.js";

test("team to readable tags", () => {
  assert.deepEqual(readableTags("hr"), ["hr", "all"]);
  assert.deepEqual(readableTags("general"), ["all"]);
});

test("a created key authenticates and only its hash is stored", () => {
  const db = openAccessDatabase(":memory:");
  const store = new ApiKeyStore(db);
  const { rawKey, keyId } = store.create("finance");

  assert.ok(rawKey.startsWith("gka_"));
  assert.deepEqual(store.authenticate(rawKey), { keyId, team: "finance" });

  const rows = JSON.stringify(db.prepare("SELECT * FROM api_keys").all());
  assert.ok(!rows.includes(rawKey), "raw key must not be stored");
  assert.ok(rows.includes(hashKey(rawKey)));
});

test("missing, unknown and malformed keys are rejected", () => {
  const store = new ApiKeyStore(openAccessDatabase(":memory:"));
  assert.equal(store.authenticate(undefined), null);
  assert.equal(store.authenticate(""), null);
  assert.equal(store.authenticate("gka_not-a-real-key"), null);
  assert.equal(store.authenticate("x".repeat(500)), null);
});

test("a revoked key stops working", () => {
  const store = new ApiKeyStore(openAccessDatabase(":memory:"));
  const { rawKey, keyId } = store.create("hr");
  assert.ok(store.authenticate(rawKey));
  assert.equal(store.revoke(keyId), true);
  assert.equal(store.authenticate(rawKey), null);
  assert.equal(store.revoke(keyId), false);
});

test("an expired key stops working", () => {
  let now = new Date("2026-01-01T00:00:00Z");
  const store = new ApiKeyStore(openAccessDatabase(":memory:"), () => now);
  const { rawKey } = store.create("hr", { expiresInDays: 7 });
  assert.ok(store.authenticate(rawKey));
  now = new Date("2026-01-09T00:00:00Z");
  assert.equal(store.authenticate(rawKey), null);
});

test("rate limiter blocks after the limit and resets with the window", () => {
  let now = 0;
  const limiter = new RateLimiter(2, 1000, () => now);
  assert.equal(limiter.allow("a"), true);
  assert.equal(limiter.allow("a"), true);
  assert.equal(limiter.allow("a"), false);
  assert.equal(limiter.allow("b"), true, "other keys are unaffected");
  now = 1000;
  assert.equal(limiter.allow("a"), true);
});

test("audit log records key id and team, trims long queries, never holds the raw key", () => {
  const db = openAccessDatabase(":memory:");
  const store = new ApiKeyStore(db);
  const audit = new AuditLog(db);
  const { rawKey, keyId } = store.create("hr");

  audit.record({ keyId, team: "hr" }, "ask", "q".repeat(800), "answered");
  const [row] = audit.recent(1);
  assert.equal(row?.key_id, keyId);
  assert.equal(row?.team, "hr");
  assert.equal(row?.query.length, 500);
  assert.ok(!JSON.stringify(db.prepare("SELECT * FROM audit_log").all()).includes(rawKey));
});
