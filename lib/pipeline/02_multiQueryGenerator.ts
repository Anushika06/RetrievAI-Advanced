import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

const SYSTEM_PROMPT =
  'Generate exactly 3 alternative versions of the given query that approach the information need from different semantic angles. Return ONLY a JSON array of 3 strings. Example: ["q1", "q2", "q3"]';

function createModel(): ChatGoogleGenerativeAI {
  return new ChatGoogleGenerativeAI({
    apiKey: process.env.GOOGLE_API_KEY,
    model: "gemini-2.5-flash",
    temperature: 0.7,
    maxOutputTokens: 512,
  });
}

export async function generateMultipleQueries(
  rewrittenQuery: string
): Promise<string[]> {
  try {
    const model = createModel();

    const response = await model.invoke([
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: rewrittenQuery },
    ]);

    const raw =
      typeof response.content === "string"
        ? response.content.trim()
        : response.content
            .map((c) => ("text" in c ? c.text : ""))
            .join("")
            .trim();

    // Strip markdown code fences if present
    const cleaned = raw.replace(/```(?:json)?\s*/g, "").replace(/```/g, "").trim();

    const parsed: unknown = JSON.parse(cleaned);

    if (
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed.every((item) => typeof item === "string")
    ) {
      return parsed as string[];
    }

    console.warn("[multiQueryGenerator] Unexpected format, using original query");
    return [rewrittenQuery];
  } catch (error) {
    console.warn(
      "[multiQueryGenerator] Failed, using original query:",
      error instanceof Error ? error.message : String(error)
    );
    return [rewrittenQuery];
  }
}
