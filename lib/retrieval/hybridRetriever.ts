import { QdrantVectorStore } from "@langchain/qdrant";
import { QdrantClient } from "@qdrant/js-client-rest";
import { createEmbedder } from "../embedder";
import BM25 from "okapibm25";
import { RetrievedChunk } from "../types";
import { fuseResults } from "./rrfFusion";

function buildQdrantClient(): QdrantClient {
  const url = process.env.QDRANT_URL;
  const apiKey = process.env.QDRANT_API_KEY;
  if (!url || !apiKey) {
    throw new Error("QDRANT_URL and QDRANT_API_KEY must be set.");
  }
  return new QdrantClient({ url, apiKey, checkCompatibility: false });
}

export async function hybridRetrieve(
  queries: string[],
  collectionId: string,
  allChunks: RetrievedChunk[],
  enableBM25: boolean = false,
  topK: number = 20
): Promise<RetrievedChunk[]> {
  try {
    const client = buildQdrantClient();
    const embedder = createEmbedder();
    const vectorStore = await QdrantVectorStore.fromExistingCollection(
      embedder,
      { client, collectionName: collectionId }
    );

    const rankedLists: RetrievedChunk[][] = [];

    // Dense retrieval
    for (const query of queries) {
      try {
        const results = await vectorStore.similaritySearchWithScore(query, topK);
        rankedLists.push(
          results.map(([doc, score]) => ({
            text: doc.pageContent,
            metadata: doc.metadata as Record<string, unknown>,
            score,
          }))
        );
      } catch (err) {
        console.warn(`[hybridRetriever] Dense search failed for query: ${query}`, err);
      }
    }

    // Sparse retrieval (BM25)
    if (enableBM25 && allChunks.length > 0) {
      for (const query of queries) {
        try {
          const queryKeywords = query.toLowerCase().split(/\s+/).filter(Boolean);
          const scores = BM25(
            allChunks.map((c) => c.text.toLowerCase()),
            queryKeywords
          ) as number[];

          const indexed = scores.map((score, idx) => ({ score, idx }));
          indexed.sort((a, b) => b.score - a.score);
          const topSparse = indexed.slice(0, topK);

          rankedLists.push(
            topSparse.map(({ idx, score }) => ({
              ...allChunks[idx],
              score,
            }))
          );
        } catch (err) {
          console.warn(`[hybridRetriever] BM25 search failed for query: ${query}`, err);
        }
      }
    }

    // Fuse everything
    return fuseResults(rankedLists, topK);
  } catch (error) {
    console.error(
      "[hybridRetriever] Critical failure:",
      error instanceof Error ? error.message : String(error)
    );
    return [];
  }
}
