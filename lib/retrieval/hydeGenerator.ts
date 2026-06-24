import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

const SYSTEM_PROMPT =
  "Write a short, plausible paragraph (3-5 sentences) that would likely appear in a factual document answering the following question. Return ONLY the paragraph.";

function createModel(): ChatGoogleGenerativeAI {
  return new ChatGoogleGenerativeAI({
    apiKey: process.env.GOOGLE_API_KEY,
    model: "gemini-2.5-flash", // Falling back to 2.5-flash
    temperature: 0.4,
    maxOutputTokens: 512,
  });
}

export async function generateHypotheticalDocument(
  query: string
): Promise<string> {
  try {
    const model = createModel();

    const response = await model.invoke([
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: query },
    ]);

    const hypothetical =
      typeof response.content === "string"
        ? response.content.trim()
        : response.content
            .map((c) => ("text" in c ? c.text : ""))
            .join("")
            .trim();

    return hypothetical || query;
  } catch (error) {
    console.warn(
      "[hydeGenerator] Failed, using original query:",
      error instanceof Error ? error.message : String(error)
    );
    return query; // Fail open
  }
}
