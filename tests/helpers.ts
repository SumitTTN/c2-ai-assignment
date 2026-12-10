import { createRuntime, type Runtime } from "../src/bootstrap.js";
import { loadConfig } from "../src/config.js";
import type { ChatMessage, ChatModel } from "../src/llm/client.js";
import type { Team } from "../src/types.js";

/** A language model stand-in: returns scripted replies and remembers what it was asked. */
export class FakeModel implements ChatModel {
  readonly calls: ChatMessage[][] = [];

  constructor(private readonly reply: string | ((messages: ChatMessage[]) => string | Error) = "Answer [1]") {}

  async complete(messages: ChatMessage[]): Promise<string> {
    this.calls.push(messages);
    const result = typeof this.reply === "function" ? this.reply(messages) : this.reply;
    if (result instanceof Error) throw result;
    return result;
  }
}

export function testRuntime(model: ChatModel = new FakeModel(), overrides: Record<string, string> = {}): Runtime {
  const config = loadConfig({ GKA_DB_PATH: ":memory:", GKA_DOCS_DIR: "data/documents", ...overrides });
  return createRuntime(config, { model });
}

export function keyFor(runtime: Runtime, team: Team): string {
  return runtime.keys.create(team).rawKey;
}
