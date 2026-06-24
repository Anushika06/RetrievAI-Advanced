import { CohereClient } from "cohere-ai";
import { RetrievedChunk } from "../types";

export interface Reranker {
  rerank(query: string, chunks: RetrievedChunk[], topN?: number): Promise<RetrievedChunk[]>;
}

export class CohereReranker implements Reranker {
  private client: CohereClient;

  constructor() {
    const apiKey = process.env.COHERE_API_KEY;
    if (!apiKey) {
      throw new Error("COHERE_API_KEY is not set.");
    }
    this.client = new CohereClient({ token: apiKey });
  }

  async rerank(
    query: string,
    chunks: RetrievedChunk[],
    topN: number = 5
  ): Promise<RetrievedChunk[]> {
    if (chunks.length === 0) return [];

    try {
      const response = await this.client.rerank({
        model: "rerank-english-v3.0",
        query,
        documents: chunks.map((c) => ({ text: c.text })),
        topN,
        returnDocuments: true,
      });

      const results: RetrievedChunk[] = response.results.map((result) => {
        const originalCandidate = chunks[result.index];
        return {
          ...originalCandidate,
          score: result.relevanceScore,
        };
      });

      return results.sort((a, b) => (b.score || 0) - (a.score || 0));
    } catch (error) {
      console.warn(
        "[CohereReranker] Failed, returning topN candidates untouched:",
        error instanceof Error ? error.message : String(error)
      );
      return chunks.slice(0, topN);
    }
  }
}
