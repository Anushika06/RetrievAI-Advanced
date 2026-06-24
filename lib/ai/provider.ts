export interface AIProviderOptions {
  model?: string;
  temperature?: number;
  maxOutputTokens?: number;
  streaming?: boolean;
  maxRetries?: number;
  timeoutMs?: number;
}

export interface MessagePayload {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AIProvider {
  /**
   * Generates a single text response.
   */
  generate(messages: MessagePayload[]): Promise<string>;

  /**
   * Returns an async iterable stream of text chunks.
   */
  stream(messages: MessagePayload[]): Promise<AsyncIterable<string>>;
}

export abstract class BaseProvider implements AIProvider {
  abstract generate(messages: MessagePayload[]): Promise<string>;
  abstract stream(messages: MessagePayload[]): Promise<AsyncIterable<string>>;
}
