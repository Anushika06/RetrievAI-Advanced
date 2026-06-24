import { RetrievedChunk } from "../types";

export interface Message {
  role: "user" | "assistant";
  content: string;
}

export function buildPromptContext(
  chunks: RetrievedChunk[],
  conversationHistory: Message[] = []
): { systemInstruction: string; userMessage: string } {
  const contextBlocks = chunks
    .map((c, i) => {
      const source = (c.metadata?.source as string) ?? "unknown";
      const page = (c.metadata?.pageApprox as number) ?? "?";
      return `[${i + 1}] Source: ${source} | ~Page ${page}\n"${c.text}"`;
    })
    .join("\n\n");

  const systemInstruction = `You are a precise document assistant. Your ONLY job is to answer 
questions based on the document excerpts provided to you below as context.

Rules you must follow strictly:
1. ONLY use information from the provided context to answer. Do not use any outside knowledge.
2. If the answer cannot be found in the context, say exactly: "I couldn't find information about that in the uploaded document."
3. When answering, briefly indicate which part of the document your answer comes from (e.g., "According to the document..." or "The document mentions on page ~X...").
4. Be concise but complete. Do not pad your answer.
5. Never make up facts, statistics, names, or figures not present in the context.

--- DOCUMENT CONTEXT ---
${contextBlocks}
--- END CONTEXT ---`;

  let historyStr = "";
  if (conversationHistory.length > 0) {
    historyStr = "--- CONVERSATION HISTORY ---\n";
    historyStr += conversationHistory
      .slice(-5) // Take last 5 messages max
      .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
      .join("\n\n");
    historyStr += "\n--- END HISTORY ---\n\n";
  }

  const userMessage = `${historyStr}Now answer the latest question using only the above context.`;

  return { systemInstruction, userMessage };
}
