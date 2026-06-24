import { createGroqProvider } from "../ai/groq";
import { safeParseArray } from "../ai/jsonParser";

const SYSTEM_PROMPT = `You are a query optimization specialist. Your task is to translate and rewrite the user's question into precise, formal queries optimized for semantic document retrieval. 
Expand abbreviations and make implicit concepts explicit. 
Generate exactly 3 alternative versions of the query that approach the information need from different semantic angles. 
Return ONLY a JSON array of 3 strings. 
Example: ["q1", "q2", "q3"]`;

export async function generateMultipleQueries(
  originalQuery: string
): Promise<string[]> {
  try {
    const provider = createGroqProvider({
      model: "llama-3.1-8b-instant",
      maxRetries: 0,
      timeoutMs: 10000,
    });

    const responseText = await provider.generate([
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: originalQuery },
    ]);

    return safeParseArray<string>(responseText, [originalQuery]);
  } catch (error) {
    console.warn(
      "[multiQuery] Failed, using original query:",
      error instanceof Error ? error.message : String(error)
    );
    // Fail open
    return [originalQuery];
  }
}
