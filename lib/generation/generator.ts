import { createGroqProvider } from "../ai/groq";

export async function generateGroundedAnswerStream(
  question: string,
  systemPromptWithContext: string
): Promise<ReadableStream<string>> {
  const provider = createGroqProvider({
    model: "llama-3.3-70b-versatile",
    temperature: 0.1,
    maxOutputTokens: 1024,
    streaming: true,
    maxRetries: 3,
  });

  const stream = await provider.stream([
    { role: "system", content: systemPromptWithContext },
    { role: "user", content: question },
  ]);

  return new ReadableStream<string>({
    async start(controller) {
      try {
        for await (const chunk of stream) {
          if (chunk) {
            controller.enqueue(chunk);
          }
        }
        controller.close();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        controller.error(new Error(`Generation failed: ${message}`));
      }
    },
  });
}

export async function generateGroundedAnswer(
  question: string,
  systemPromptWithContext: string
): Promise<string> {
  const provider = createGroqProvider({
    model: "llama-3.3-70b-versatile",
    temperature: 0.1,
    maxOutputTokens: 1024,
    streaming: false,
    maxRetries: 3,
  });

  const answer = await provider.generate([
    { role: "system", content: systemPromptWithContext },
    { role: "user", content: question },
  ]);

  return answer;
}
