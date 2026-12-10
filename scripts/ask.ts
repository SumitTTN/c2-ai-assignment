import { parseArgs } from "node:util";
import { createRuntime } from "../src/bootstrap.js";
import { loadConfig } from "../src/config.js";
import { TEAMS, type Team } from "../src/types.js";

// Local developer shortcut: asks as a team without creating a key. It never opens a network port.
const { values, positionals } = parseArgs({
  options: { team: { type: "string", default: "general" } },
  allowPositionals: true,
});

const team = values.team as Team;
const question = positionals.join(" ").trim();
if (!TEAMS.includes(team) || question === "") {
  console.error(`Usage: npm run ask -- "your question" --team <${TEAMS.join("|")}>`);
  process.exit(1);
}

const runtime = createRuntime(loadConfig());
try {
  const result = await runtime.service.ask({ keyId: "local-cli", team }, question);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : "Request failed");
  process.exit(1);
}
