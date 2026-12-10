export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export interface ChatModel {
  complete(messages: ChatMessage[]): Promise<string>;
}

/** Thrown for every model failure. The message is generic on purpose; provider details are never exposed. */
export class LlmUnavailableError extends Error {
  constructor() {
    super("The assistant is unavailable.");
  }
}

export interface LlmSettings {
  baseUrl: string;
  model: string;
  apiKey: string;
}

/** Minimal client for any OpenAI-compatible `/chat/completions` endpoint. */
export class OpenAiCompatibleModel implements ChatModel {
  constructor(
    private readonly settings: LlmSettings,
    private readonly timeoutMs = 30_000,
  ) {}

  async complete(messages: ChatMessage[]): Promise<string> {
    const { baseUrl, model, apiKey } = this.settings;
    if (!baseUrl || !model || !apiKey) throw new LlmUnavailableError();

    try {
      const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, messages, temperature: 0 }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) throw new LlmUnavailableError();
      const payload = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
      const content = payload.choices?.[0]?.message?.content;
      if (typeof content !== "string" || content.trim() === "") throw new LlmUnavailableError();
      return content;
    } catch {
      throw new LlmUnavailableError();
    }
  }
}
