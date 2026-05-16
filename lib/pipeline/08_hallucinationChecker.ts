import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

const SYSTEM_PROMPT =
  'Evaluate if all factual claims in the answer are supported by the context. Return ONLY JSON: { "isFaithful": boolean, "confidence": number 0-1, "unsupportedClaims": [string] }';

export interface HallucinationCheckResult {
  isFaithful: boolean;
  confidence: number;
  unsupportedClaims: string[];
}

function createModel(): ChatGoogleGenerativeAI {
  return new ChatGoogleGenerativeAI({
    apiKey: process.env.GOOGLE_API_KEY,
    model: "gemini-2.5-flash",
    temperature: 0.0,
    maxOutputTokens: 512,
  });
}

export async function checkHallucination(
  answer: string,
  context: string
): Promise<HallucinationCheckResult> {
  try {
    const model = createModel();

    const userMessage = `Context:\n${context}\n\nAnswer:\n${answer}`;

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

    // Strip markdown code fences if present
    const cleaned = raw.replace(/```(?:json)?\s*/g, "").replace(/```/g, "").trim();

    const parsed: unknown = JSON.parse(cleaned);

    if (
      parsed &&
      typeof parsed === "object" &&
      "isFaithful" in parsed &&
      "confidence" in parsed &&
      "unsupportedClaims" in parsed
    ) {
      const obj = parsed as {
        isFaithful: boolean;
        confidence: number;
        unsupportedClaims: string[];
      };

      return {
        isFaithful: Boolean(obj.isFaithful),
        confidence: Math.max(0, Math.min(1, Number(obj.confidence))),
        unsupportedClaims: Array.isArray(obj.unsupportedClaims)
          ? obj.unsupportedClaims.map(String)
          : [],
      };
    }

    return { isFaithful: true, confidence: 0.5, unsupportedClaims: [] };
  } catch (error) {
    console.warn(
      "[hallucinationChecker] Failed:",
      error instanceof Error ? error.message : String(error)
    );
    return { isFaithful: true, confidence: 0.5, unsupportedClaims: [] };
  }
}
