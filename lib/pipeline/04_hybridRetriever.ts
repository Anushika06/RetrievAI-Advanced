import { QdrantVectorStore } from "@langchain/qdrant";
import { QdrantClient } from "@qdrant/js-client-rest";
import { createEmbedder } from "../embedder";
import BM25 from "okapibm25";

export interface HybridResult {
  text: string;
  metadata: Record<string, unknown>;
  score: number;
}

interface RankedItem {
  text: string;
  metadata: Record<string, unknown>;
  rrfScore: number;
}

function buildQdrantClient(): QdrantClient {
  const url = process.env.QDRANT_URL;
  const apiKey = process.env.QDRANT_API_KEY;

  if (!url || !apiKey) {
    throw new Error("QDRANT_URL and QDRANT_API_KEY must be set.");
  }

  return new QdrantClient({ url, apiKey, checkCompatibility: false });
}

/**
 * Reciprocal Rank Fusion score component for a single rank position.
 * k=60 is the standard RRF constant.
 */
function rrfScore(rank: number, k: number = 60): number {
  return 1 / (k + rank);
}

export async function hybridRetrieve(
  queries: string[],
  collectionId: string,
  allDocumentChunks: string[],
  topK: number = 20
): Promise<HybridResult[]> {
  try {
    const client = buildQdrantClient();
    const embedder = createEmbedder();

    // ── Dense retrieval via Qdrant ──────────────────────────────
    const denseResultsMap = new Map<
      string,
      { text: string; metadata: Record<string, unknown>; ranks: number[] }
    >();

    const vectorStore = await QdrantVectorStore.fromExistingCollection(
      embedder,
      { client, collectionName: collectionId }
    );

    for (const query of queries) {
      try {
        const results = await vectorStore.similaritySearchWithScore(query, topK);

        results.forEach(([doc, _score], rank) => {
          const key = doc.pageContent.slice(0, 200); // dedup key
          const existing = denseResultsMap.get(key);

          if (existing) {
            existing.ranks.push(rank);
          } else {
            denseResultsMap.set(key, {
              text: doc.pageContent,
              metadata: doc.metadata as Record<string, unknown>,
              ranks: [rank],
            });
          }
        });
      } catch (err) {
        console.warn(
          "[hybridRetriever] Dense search failed for query:",
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    // ── Sparse retrieval via BM25 ──────────────────────────────
    const sparseResultsMap = new Map<
      string,
      { text: string; ranks: number[] }
    >();

    if (allDocumentChunks.length > 0) {
      for (const query of queries) {
        try {
          const queryKeywords = query.toLowerCase().split(/\s+/).filter(Boolean);

          // okapibm25 returns scores in document order
          const scores = BM25(
            allDocumentChunks.map((c) => c.toLowerCase()),
            queryKeywords
          ) as number[];

          // Create indexed array and sort by score descending
          const indexed = scores.map((score, idx) => ({ score, idx }));
          indexed.sort((a, b) => b.score - a.score);

          // Take top results
          const topSparse = indexed.slice(0, topK);

          topSparse.forEach(({ idx }, rank) => {
            const text = allDocumentChunks[idx];
            const key = text.slice(0, 200);
            const existing = sparseResultsMap.get(key);

            if (existing) {
              existing.ranks.push(rank);
            } else {
              sparseResultsMap.set(key, { text, ranks: [rank] });
            }
          });
        } catch (err) {
          console.warn(
            "[hybridRetriever] BM25 search failed for query:",
            err instanceof Error ? err.message : String(err)
          );
        }
      }
    }

    // ── Reciprocal Rank Fusion ──────────────────────────────────
    const fusedMap = new Map<string, RankedItem>();

    // Process dense results
    for (const [key, { text, metadata, ranks }] of Array.from(denseResultsMap)) {
      const denseRRF = ranks.reduce((sum: number, r: number) => sum + rrfScore(r), 0);
      fusedMap.set(key, { text, metadata, rrfScore: denseRRF });
    }

    // Merge sparse results
    for (const [key, { text, ranks }] of Array.from(sparseResultsMap)) {
      const sparseRRF = ranks.reduce((sum: number, r: number) => sum + rrfScore(r), 0);
      const existing = fusedMap.get(key);

      if (existing) {
        existing.rrfScore += sparseRRF;
      } else {
        fusedMap.set(key, { text, metadata: {}, rrfScore: sparseRRF });
      }
    }

    // Sort by fused RRF score and return top K
    const fusedResults = Array.from(fusedMap.values())
      .sort((a, b) => b.rrfScore - a.rrfScore)
      .slice(0, topK)
      .map((item) => ({
        text: item.text,
        metadata: item.metadata,
        score: item.rrfScore,
      }));

    return fusedResults;
  } catch (error) {
    console.error(
      "[hybridRetriever] Critical failure:",
      error instanceof Error ? error.message : String(error)
    );
    return [];
  }
}
