import { ChatGroq } from "@langchain/groq";
import { AIProvider, AIProviderOptions, MessagePayload } from "./provider";

export class GroqProvider implements AIProvider {
  private model: ChatGroq;

  constructor(options: AIProviderOptions = {}) {
    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
      throw new Error("GROQ_API_KEY is not set in environment variables.");
    }

    const modelName = options.model || "llama-3.3-70b-versatile";

    this.model = new ChatGroq({
      apiKey,
      model: modelName,
      temperature: options.temperature ?? 0.1,
      maxTokens: options.maxOutputTokens ?? 1024,
      streaming: options.streaming ?? false,
      maxRetries: options.maxRetries ?? 0,
      timeout: options.timeoutMs, // Request-level timeout
    });
  }

  async generate(messages: MessagePayload[]): Promise<string> {
    const formattedMessages = messages.map(m => [m.role, m.content] as [string, string]);
    const response = await this.model.invoke(formattedMessages);
    
    if (typeof response.content === "string") {
      return response.content.trim();
    }
    
    if (Array.isArray(response.content)) {
      return response.content
        .map((c) => ("text" in c ? c.text : ""))
        .join("")
        .trim();
    }
    
    return "";
  }

  async stream(messages: MessagePayload[]): Promise<AsyncIterable<string>> {
    const formattedMessages = messages.map(m => [m.role, m.content] as [string, string]);
    const stream = await this.model.stream(formattedMessages);
    
    // Convert Langchain stream to standard AsyncIterable of strings
    async function* stringStream() {
      for await (const chunk of stream) {
        if (typeof chunk.content === "string") {
          yield chunk.content;
        } else if (Array.isArray(chunk.content)) {
          yield chunk.content
            .map((c) => ("text" in c ? c.text : ""))
            .join("");
        }
      }
    }
    
    return stringStream();
  }
}

/**
 * Factory function to instantiate the Groq provider
 */
export function createGroqProvider(options: AIProviderOptions = {}): AIProvider {
  return new GroqProvider(options);
}
