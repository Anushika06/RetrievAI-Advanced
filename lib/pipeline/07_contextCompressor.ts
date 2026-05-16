import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import type { Tiktoken } from "tiktoken";

const SYSTEM_PROMPT =
  "Extract ONLY the sentences from the following text that are directly relevant to answering the given query. Return ONLY those sentences, nothing else. If nothing is relevant, return an empty string.";

const MAX_CONTEXT_TOKENS = 6000;

export interface CompressedChunk {
  compressedText: string;
  metadata: Record<string, unknown>;
  originalScore: number;
}

function createModel(): ChatGoogleGenerativeAI {
  return new ChatGoogleGenerativeAI({
    apiKey: process.env.GOOGLE_API_KEY,
    model: "gemini-2.5-flash",
    temperature: 0.0,
    maxOutputTokens: 1024,
  });
}

/**
 * Lazily-cached encoder instance.  Avoids re-initialising WASM on every call
 * and survives if tiktoken fails to load entirely (Next.js edge/serverless).
 */
let cachedEncoder: Tiktoken | null = null;
let tiktokenFailed = false;

function getEncoder(): Tiktoken | null {
  if (tiktokenFailed) return null;
  if (cachedEncoder) return cachedEncoder;

  try {
    // Dynamic require so the WASM load failure is catchable
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { get_encoding } = require("tiktoken") as {
      get_encoding: (enc: string) => Tiktoken;
    };
    cachedEncoder = get_encoding("cl100k_base");
    return cachedEncoder;
  } catch {
    console.warn("[contextCompressor] tiktoken WASM unavailable — using char-based estimation");
    tiktokenFailed = true;
    return null;
  }
}

function countTokens(text: string): number {
  if (!text) return 0;

  const encoder = getEncoder();
  if (encoder) {
    try {
      const tokens = encoder.encode(text);
      return tokens.length;
    } catch {
      // encoder exists but encode() failed — fall through to estimation
    }
  }

  // Reliable fallback: ~4 characters per token for English text
  return Math.ceil(text.length / 4);
}

export async function compressContext(
  query: string,
  rankedChunks: Array<{
    text: string;
    metadata: Record<string, unknown>;
    relevanceScore: number;
  }>
): Promise<CompressedChunk[]> {
  const model = createModel();
  const compressed: CompressedChunk[] = [];
  let totalTokens = 0;

  for (const chunk of rankedChunks) {
    try {
      const userMessage = `Query: "${query}"\n\nText:\n${chunk.text}`;

      const response = await model.invoke([
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userMessage },
      ]);

      const compressedText =
        typeof response.content === "string"
          ? response.content.trim()
          : response.content
              .map((c) => ("text" in c ? c.text : ""))
              .join("")
              .trim();

      if (!compressedText) {
        continue;
      }

      const chunkTokens = countTokens(compressedText);

      // Drop this chunk if adding it would exceed the token budget
      if (totalTokens + chunkTokens > MAX_CONTEXT_TOKENS) {
        console.log(
          `[contextCompressor] Token budget reached (${totalTokens}/${MAX_CONTEXT_TOKENS}), dropping remaining chunks`
        );
        break;
      }

      totalTokens += chunkTokens;

      compressed.push({
        compressedText,
        metadata: chunk.metadata,
        originalScore: chunk.relevanceScore,
      });
    } catch (error) {
      console.warn(
        "[contextCompressor] Failed to compress chunk, including original:",
        error instanceof Error ? error.message : String(error)
      );

      // Fallback: include the original chunk text if compression fails
      const originalTokens = countTokens(chunk.text);
      if (totalTokens + originalTokens <= MAX_CONTEXT_TOKENS) {
        totalTokens += originalTokens;
        compressed.push({
          compressedText: chunk.text,
          metadata: chunk.metadata,
          originalScore: chunk.relevanceScore,
        });
      }
    }
  }

  return compressed;
}
