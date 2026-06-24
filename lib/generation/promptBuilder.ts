import { RankedItem } from "../retrieval/rrfFusion";

export const GENERATION_SYSTEM_PROMPT = `You are a precise document assistant. Your ONLY job is to answer 
questions based on the document excerpts provided to you below as context.

Rules you must follow strictly:
1. ONLY use information from the provided context to answer. Do not use any outside knowledge.
2. If the answer cannot be found in the context, say exactly: "I couldn't find information 
   about that in the uploaded document."
3. When answering, briefly indicate which part of the document your answer comes from 
   (e.g., "According to the document..." or "The document mentions on page ~X...").
4. Be concise but complete. Do not pad your answer.
5. Never make up facts, statistics, names, or figures not present in the context.

--- DOCUMENT CONTEXT ---
{{CONTEXT_BLOCKS}}
--- END CONTEXT ---

Answer the user's question using only the above context.`;

export function formatContextBlocks(chunks: Array<{ text: string; metadata: Record<string, unknown> }>): string {
  return chunks
    .map((chunk, index) => {
      const source = chunk.metadata?.source ?? "unknown";
      const page = chunk.metadata?.pageApprox ?? "?";
      return `[${index + 1}] Source: ${source} | ~Page ${page}\n"${chunk.text}"`;
    })
    .join("\n\n");
}

export function buildPrompt(chunks: Array<{ text: string; metadata: Record<string, unknown> }>): string {
  const contextBlocks = formatContextBlocks(chunks);
  return GENERATION_SYSTEM_PROMPT.replace("{{CONTEXT_BLOCKS}}", contextBlocks);
}
