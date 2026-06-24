import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

function extractJSONArray(text: string): string[] | null {
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) return null;
  
  try {
    const parsed = JSON.parse(match[0]);
    if (Array.isArray(parsed)) return parsed;
  } catch (e) {
    return null;
  }
  return null;
}

export async function generateMultiQuery(
  originalQuery: string
): Promise<string[]> {
  try {
    const model = new ChatGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_API_KEY,
      model: "gemini-2.5-flash", // Falling back to 2.5-flash due to API availability
      temperature: 0.2,
      maxOutputTokens: 512,
      maxRetries: 0, // Prevent silent Langchain retries on flaky network
    });

    const prompt = `Generate exactly 3 retrieval-focused query variants for the given user query.

Return ONLY a JSON array containing the original/rewritten query plus the variants.

Example:
[
  "query1",
  "query2",
  "query3"
]

No markdown.
No explanations.
No code fences.

User Query: "${originalQuery}"`;

    const response = await model.invoke(prompt);
    
    let content = typeof response.content === "string" 
      ? response.content 
      : response.content.map(c => ("text" in c ? c.text : "")).join("");
      
    console.log("[multiQuery] Raw response:", content);
    
    // Strip possible markdown
    const cleanContent = content.replace(/```json/gi, "").replace(/```/g, "").trim();
    
    let queries: string[] | null = null;
    
    try {
      queries = JSON.parse(cleanContent);
    } catch (e) {
      console.warn("[multiQuery] Direct JSON.parse failed, attempting regex extraction...");
      queries = extractJSONArray(cleanContent);
    }
    
    if (Array.isArray(queries) && queries.length > 0) {
      const validQueries = queries.filter(q => typeof q === "string" && q.trim() !== "");
      const finalQueries = Array.from(new Set([originalQuery, ...validQueries]));
      console.log("[multiQuery] Parsed queries:", finalQueries);
      return finalQueries;
    }
    
    console.warn("[multiQuery] Parsed result is not a valid array, failing open.");
    return [originalQuery];
  } catch (error) {
    console.warn("[multiQuery] Failed to generate variants, failing open:", error instanceof Error ? error.message : String(error));
    return [originalQuery]; // Fail open, no retries
  }
}
