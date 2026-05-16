import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

const SYSTEM_PROMPT =
  'Score how well the excerpts answer the query on a scale of 1-10. Return ONLY JSON: { "score": <number>, "reason": "<short string>" }';

export interface RelevanceJudgment {
  score: number;
  shouldProceed: boolean;
  reason: string;
}

function createModel(): ChatGoogleGenerativeAI {
  return new ChatGoogleGenerativeAI({
    apiKey: process.env.GOOGLE_API_KEY,
    model: "gemini-2.5-flash",
    temperature: 0.1,
    maxOutputTokens: 256,
  });
}

export async function judgeRelevance(
  query: string,
  topChunks: Array<{ text: string }>
): Promise<RelevanceJudgment> {
  try {
    const model = createModel();

    // Use only the top 2 chunks for judging
    const excerpts = topChunks
      .slice(0, 2)
      .map((c, i) => `[Excerpt ${i + 1}]: ${c.text}`)
      .join("\n\n");

    const userMessage = `Query: "${query}"\n\nExcerpts:\n${excerpts}`;

    const response = await model.invoke([
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userMessage },
    ]);

    const raw =
      typeof response.content === "string"
        ? response.content.trim()
        : response.content
            .map((c) => ("text" in c ? c.text : ""))
            .join("")
            .trim();

    let score = 7;
    let reason = "fallback: unparseable response";

    try {
      // Strip markdown code fences if present
      const cleaned = raw.replace(/```(?:json)?\s*/g, "").replace(/```/g, "").trim();
      const parsed: unknown = JSON.parse(cleaned);

      if (
        parsed &&
        typeof parsed === "object" &&
        "score" in parsed &&
        "reason" in parsed
      ) {
        const obj = parsed as { score: number; reason: string };
        score = Math.max(1, Math.min(10, Math.round(obj.score)));
        reason = String(obj.reason);
      }
    } catch (parseError) {
      // Fallback: try to extract score via regex if JSON parsing fails
      const scoreMatch = raw.match(/"score"\s*:\s*(\d+)/i);
      if (scoreMatch && scoreMatch[1]) {
        score = Math.max(1, Math.min(10, parseInt(scoreMatch[1], 10)));
        reason = "Regex extracted score (JSON was truncated)";
      } else {
        throw parseError; // Go to outer catch
      }
    }

    return {
      score,
      shouldProceed: score >= 4,
      reason,
    };
  } catch (error) {
    console.warn(
      "[relevanceJudge] Failed:",
      error instanceof Error ? error.message : String(error)
    );
    return { score: 7, shouldProceed: true, reason: "fallback" };
  }
}
