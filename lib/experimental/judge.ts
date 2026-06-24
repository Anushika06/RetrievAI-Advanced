import { createGroqProvider } from "../ai/groq";
import { safeParseObject } from "../ai/jsonParser";

export interface JudgeResult {
  isRelevant: boolean;
  score: number; // 0-10
  reasoning: string;
}

const JUDGE_PROMPT = `You are an impartial relevance judge. 
Given a user query and a set of retrieved document excerpts, evaluate if the documents contain relevant information to answer the query.
Return ONLY a JSON object with this exact structure:
{
  "isRelevant": true/false,
  "score": <number 0-10>,
  "reasoning": "<short sentence explaining why>"
}`;

export async function judgeRelevance(
  query: string,
  chunks: Array<{ text: string }>
): Promise<JudgeResult> {
  const fallback: JudgeResult = {
    isRelevant: true,
    score: 5,
    reasoning: "Judge bypassed or failed (fail-open)",
  };

  try {
    const provider = createGroqProvider({
      model: "llama-3.1-8b-instant",
      maxRetries: 0,
      timeoutMs: 10000,
    });

    const context = chunks.map((c, i) => `[${i + 1}] ${c.text}`).join("\n\n");

    const responseText = await provider.generate([
      { role: "system", content: JUDGE_PROMPT },
      { role: "user", content: `Query: ${query}\n\nDocuments:\n${context}` },
    ]);

    return safeParseObject<JudgeResult>(responseText, fallback);
  } catch (error) {
    console.warn(
      "[judge] Failed to evaluate relevance, failing open:",
      error instanceof Error ? error.message : String(error)
    );
    return fallback;
  }
}
