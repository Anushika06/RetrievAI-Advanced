import { QdrantVectorStore } from "@langchain/qdrant";
import { QdrantClient } from "@qdrant/js-client-rest";
import { createEmbedder } from "../embedder";
import BM25 from "okapibm25";
import { RankedItem } from "./rrfFusion";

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
  allDocumentChunks: string[],
  topK: number = 20,
  enableBM25: boolean = true
): Promise<{ denseLists: RankedItem[][]; sparseLists: RankedItem[][] }> {
  const denseLists: RankedItem[][] = [];
  const sparseLists: RankedItem[][] = [];

  try {
    const client = buildQdrantClient();
    const embedder = createEmbedder();

    const vectorStore = await QdrantVectorStore.fromExistingCollection(
      embedder,
      { client, collectionName: collectionId }
    );

    // Dense retrieval
    for (const query of queries) {
      try {
        const results = await vectorStore.similaritySearchWithScore(query, topK);
        const list: RankedItem[] = results.map(([doc, _score], index) => ({
          text: doc.pageContent,
          metadata: doc.metadata as Record<string, unknown>,
          rank: index,
        }));
        denseLists.push(list);
      } catch (err) {
        console.warn(
          "[hybridRetriever] Dense search failed for query:",
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    // Sparse retrieval
    if (enableBM25 && allDocumentChunks.length > 0) {
      for (const query of queries) {
        try {
          const queryKeywords = query.toLowerCase().split(/\s+/).filter(Boolean);

          const scores = BM25(
            allDocumentChunks.map((c) => c.toLowerCase()),
            queryKeywords
          ) as number[];

          const indexed = scores.map((score, idx) => ({ score, idx }));
          indexed.sort((a, b) => b.score - a.score);

          const topSparse = indexed.slice(0, topK);
          const list: RankedItem[] = topSparse.map(({ idx }, rank) => ({
            text: allDocumentChunks[idx],
            metadata: {}, // BM25 doesn't inherently retrieve Qdrant metadata here, but we pass empty object to fail open safely
            rank,
          }));
          sparseLists.push(list);
        } catch (err) {
          console.warn(
            "[hybridRetriever] BM25 search failed for query:",
            err instanceof Error ? err.message : String(err)
          );
        }
      }
    }

    return { denseLists, sparseLists };
  } catch (error) {
    console.error(
      "[hybridRetriever] Critical failure:",
      error instanceof Error ? error.message : String(error)
    );
    // Fail open
    return { denseLists: [], sparseLists: [] };
  }
}
