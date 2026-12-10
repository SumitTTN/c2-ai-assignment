// Node 20 cannot expand globs or run .ts files with --test, so list the files here.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const dir = "tests";
const files = readdirSync(dir)
  .filter((name) => name.endsWith(".test.ts"))
  .map((name) => join(dir, name));

const result = spawnSync(process.execPath, ["--import", "tsx", "--test", ...files], {
  stdio: "inherit",
});
process.exit(result.status ?? 1);
