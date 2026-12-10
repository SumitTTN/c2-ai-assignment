import { parseArgs } from "node:util";
import { ApiKeyStore } from "../src/access/apiKeys.js";
import { openAccessDatabase } from "../src/access/database.js";
import { loadConfig } from "../src/config.js";
import { TEAMS, type Team } from "../src/types.js";

const { values } = parseArgs({
  options: {
    team: { type: "string" },
    label: { type: "string" },
    days: { type: "string" },
    revoke: { type: "string" },
  },
});

const store = new ApiKeyStore(openAccessDatabase(loadConfig().dbPath));

if (values.revoke) {
  console.log(store.revoke(values.revoke) ? `Revoked ${values.revoke}` : `No active key with id ${values.revoke}`);
} else if (values.team && TEAMS.includes(values.team as Team)) {
  const expiresInDays = values.days ? Number(values.days) : undefined;
  if (expiresInDays !== undefined && !(expiresInDays > 0)) {
    console.error("--days must be a positive number");
    process.exit(1);
  }
  const { rawKey, keyId } = store.create(values.team as Team, { label: values.label, expiresInDays });
  console.log(`key id : ${keyId}`);
  console.log(`team   : ${values.team}`);
  console.log(`key    : ${rawKey}`);
  console.log("Copy the key now. It is not stored and cannot be shown again.");
} else {
  console.error(`Usage: create-key --team <${TEAMS.join("|")}> [--label text] [--days n]\n       create-key --revoke <key id>`);
  process.exit(1);
}
