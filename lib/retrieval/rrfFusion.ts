export interface RankedItem {
  text: string;
  metadata: Record<string, unknown>;
  rank: number;
}

export interface FusedResult {
  text: string;
  metadata: Record<string, unknown>;
  score: number;
}

/**
 * Reciprocal Rank Fusion score component for a single rank position.
 * k=60 is the standard RRF constant.
 */
function rrfScore(rank: number, k: number = 60): number {
  return 1 / (k + rank);
}

/**
 * Fuses results from multiple retrieval strategies using RRF.
 * Uses the first 200 characters of `text` as the deduplication key.
 */
export function fuseResultsRRF(
  denseResultLists: RankedItem[][],
  sparseResultLists: RankedItem[][],
  topK: number = 20
): FusedResult[] {
  try {
    const fusedMap = new Map<string, { text: string; metadata: Record<string, unknown>; rrfScore: number }>();

    const processLists = (lists: RankedItem[][]) => {
      for (const list of lists) {
        for (const item of list) {
          const key = item.text.slice(0, 200);
          const score = rrfScore(item.rank);

          const existing = fusedMap.get(key);
          if (existing) {
            existing.rrfScore += score;
          } else {
            fusedMap.set(key, { text: item.text, metadata: item.metadata, rrfScore: score });
          }
        }
      }
    };

    processLists(denseResultLists);
    processLists(sparseResultLists);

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
    console.warn(
      "[rrfFusion] Failed, failing open with empty results:",
      error instanceof Error ? error.message : String(error)
    );
    return [];
  }
}
