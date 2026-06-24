import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { RetrievedChunk } from "../types";

export interface JudgeResult {
  confidence: "HIGH_CONFIDENCE" | "LOW_CONFIDENCE";
  reason: string;
}

export async function judgeRetrieval(
  query: string,
  chunks: RetrievedChunk[]
): Promise<JudgeResult> {
  if (chunks.length === 0) {
    return { confidence: "LOW_CONFIDENCE", reason: "No chunks retrieved." };
  }

  try {
    const model = new ChatGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_API_KEY,
      model: "gemini-2.5-flash", // Falling back to 2.5-flash
      temperature: 0.1,
      maxOutputTokens: 128,
    });

    const contextText = chunks.map((c, i) => `[${i + 1}] ${c.text}`).join("\n\n");

    const prompt = `You are a Retrieval Judge. Evaluate if the provided document chunks contain enough information to answer the user's query.

User Query: "${query}"

Retrieved Chunks:
${contextText}

Respond ONLY with a JSON object. No markdown, no backticks.
Format:
{
  "confidence": "HIGH_CONFIDENCE" or "LOW_CONFIDENCE",
  "reason": "Brief 1-sentence reason"
}`;

    const response = await model.invoke(prompt);
    
    let content = typeof response.content === "string" 
      ? response.content 
      : response.content.map(c => ("text" in c ? c.text : "")).join("");
      
    content = content.replace(/```json/g, "").replace(/```/g, "").trim();
    
    const parsed = JSON.parse(content) as JudgeResult;
    
    if (parsed.confidence === "HIGH_CONFIDENCE" || parsed.confidence === "LOW_CONFIDENCE") {
      return parsed;
    }
    
    return { confidence: "HIGH_CONFIDENCE", reason: "Judge parsing failed, assuming high." };
  } catch (error) {
    console.warn("[retrievalJudge] Evaluation failed, failing open (HIGH_CONFIDENCE):", error);
    return { confidence: "HIGH_CONFIDENCE", reason: "Judge execution failed." };
  }
}
