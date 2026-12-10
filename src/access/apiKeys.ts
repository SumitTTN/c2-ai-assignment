import { createHash, randomBytes } from "node:crypto";
import type Database from "better-sqlite3";
import { TEAMS, type Principal, type Team } from "../types.js";

const KEY_PREFIX = "gka_";

export function hashKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

export interface CreatedKey {
  /** Shown once. Only its SHA-256 hash is stored. */
  rawKey: string;
  keyId: string;
}

export class ApiKeyStore {
  constructor(
    private readonly db: Database.Database,
    private readonly now: () => Date = () => new Date(),
  ) {}

  create(team: Team, options: { label?: string; expiresInDays?: number } = {}): CreatedKey {
    if (!TEAMS.includes(team)) throw new Error(`Unknown team "${team}"`);
    const rawKey = `${KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
    const keyHash = hashKey(rawKey);
    const keyId = keyHash.slice(0, 12);
    const created = this.now();
    const expiresAt = options.expiresInDays
      ? new Date(created.getTime() + options.expiresInDays * 86_400_000).toISOString()
      : null;

    this.db
      .prepare("INSERT INTO api_keys (key_id, key_hash, team, label, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(keyId, keyHash, team, options.label ?? null, created.toISOString(), expiresAt);
    return { rawKey, keyId };
  }

  revoke(keyId: string): boolean {
    const result = this.db
      .prepare("UPDATE api_keys SET revoked_at = ? WHERE key_id = ? AND revoked_at IS NULL")
      .run(this.now().toISOString(), keyId);
    return result.changes > 0;
  }

  /**
   * Returns the caller for a raw key, or null. Missing, unknown, revoked and expired
   * keys are indistinguishable to the caller on purpose.
   */
  authenticate(rawKey: string | undefined): Principal | null {
    if (!rawKey || !rawKey.startsWith(KEY_PREFIX) || rawKey.length > 200) return null;
    const row = this.db
      .prepare("SELECT key_id, team, expires_at, revoked_at FROM api_keys WHERE key_hash = ?")
      .get(hashKey(rawKey)) as
      | { key_id: string; team: string; expires_at: string | null; revoked_at: string | null }
      | undefined;

    if (!row || row.revoked_at) return null;
    if (row.expires_at && new Date(row.expires_at).getTime() <= this.now().getTime()) return null;
    if (!TEAMS.includes(row.team as Team)) return null;
    return { keyId: row.key_id, team: row.team as Team };
  }
}
