import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

const SYSTEM_PROMPT =
  "You are a query optimization specialist. Rewrite the user's question into a precise, formal query optimized for semantic document retrieval. Expand abbreviations, make implicit concepts explicit. Return ONLY the rewritten query.";

function createModel(): ChatGoogleGenerativeAI {
  return new ChatGoogleGenerativeAI({
    apiKey: process.env.GOOGLE_API_KEY,
    model: "gemini-2.5-flash",
    temperature: 0.2,
    maxOutputTokens: 256,
  });
}

export async function rewriteQuery(originalQuery: string): Promise<string> {
  try {
    const model = createModel();

    const response = await model.invoke([
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: originalQuery },
    ]);

    const rewritten =
      typeof response.content === "string"
        ? response.content.trim()
        : response.content
            .map((c) => ("text" in c ? c.text : ""))
            .join("")
            .trim();

    return rewritten || originalQuery;
  } catch (error) {
    console.warn(
      "[queryRewriter] Failed, using original query:",
      error instanceof Error ? error.message : String(error)
    );
    return originalQuery;
  }
}
