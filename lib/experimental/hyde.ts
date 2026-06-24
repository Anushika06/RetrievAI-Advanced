import { createGroqProvider } from "../ai/groq";

const HYDE_SYSTEM_PROMPT = `You are an expert answering questions. 
Write a short, hypothetical document snippet (2-3 sentences) that directly answers the user's question. 
Do not explain yourself. Do not say "Here is a hypothetical document". 
Write ONLY the hypothetical text itself, as it would appear in a real document.`;

export async function generateHypotheticalDocument(
  query: string
): Promise<string> {
  try {
    const provider = createGroqProvider({
      model: "llama-3.1-8b-instant",
      maxRetries: 0,
      timeoutMs: 10000,
    });

    const responseText = await provider.generate([
      { role: "system", content: HYDE_SYSTEM_PROMPT },
      { role: "user", content: query },
    ]);

    return responseText;
  } catch (error) {
    console.warn(
      "[hyde] Generation failed, bypassing HyDE:",
      error instanceof Error ? error.message : String(error)
    );
    return "";
  }
}
