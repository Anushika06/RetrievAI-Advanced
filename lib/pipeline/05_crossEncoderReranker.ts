import { CohereClient } from "cohere-ai";

export interface RerankCandidate {
  text: string;
  metadata: Record<string, unknown>;
}

export interface RerankedResult {
  text: string;
  metadata: Record<string, unknown>;
  relevanceScore: number;
}

function createCohereClient(): CohereClient {
  const apiKey = process.env.COHERE_API_KEY;

  if (!apiKey) {
    throw new Error(
      "COHERE_API_KEY is not set. Please add it to your .env.local file."
    );
  }

  return new CohereClient({ token: apiKey });
}

export async function rerankWithCrossEncoder(
  query: string,
  candidates: RerankCandidate[],
  topN: number = 5
): Promise<RerankedResult[]> {
  try {
    if (candidates.length === 0) {
      return [];
    }

    const client = createCohereClient();

    const response = await client.rerank({
      model: "rerank-english-v3.0",
      query,
      documents: candidates.map((c) => ({ text: c.text })),
      topN,
      returnDocuments: true,
    });

    const results: RerankedResult[] = response.results.map((result) => {
      const originalCandidate = candidates[result.index];
      return {
        text: originalCandidate.text,
        metadata: originalCandidate.metadata,
        relevanceScore: result.relevanceScore,
      };
    });

    return results.sort((a, b) => b.relevanceScore - a.relevanceScore);
  } catch (error) {
    console.warn(
      "[crossEncoderReranker] Failed, returning first topN candidates:",
      error instanceof Error ? error.message : String(error)
    );

    // Fallback: return first topN candidates untouched
    return candidates.slice(0, topN).map((c) => ({
      text: c.text,
      metadata: c.metadata,
      relevanceScore: 0,
    }));
  }
}
