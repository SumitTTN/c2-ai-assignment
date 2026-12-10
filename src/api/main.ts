import { createRuntime } from "../bootstrap.js";
import { loadConfig } from "../config.js";
import { buildApp } from "./app.js";

const config = loadConfig();
const runtime = createRuntime(config);
const app = buildApp(runtime);

const host = process.env.GKA_HOST || "127.0.0.1";
await app.listen({ port: config.apiPort, host });
console.log(`API listening on http://${host}:${config.apiPort} (${runtime.index.size} sections indexed)`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}
