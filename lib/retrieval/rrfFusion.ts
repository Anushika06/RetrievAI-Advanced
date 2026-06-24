import { RetrievedChunk } from "../types";

/**
 * Reciprocal Rank Fusion score component for a single rank position.
 * k=60 is the standard RRF constant.
 */
export function rrfScore(rank: number, k: number = 60): number {
  return 1 / (k + rank);
}

/**
 * Fuses multiple ranked lists of chunks using Reciprocal Rank Fusion.
 * The input should be an array of chunk arrays, where each inner array
 * is a ranked list of chunks retrieved from a specific query or method.
 */
export function fuseResults(
  rankedLists: RetrievedChunk[][],
  topK: number = 20
): RetrievedChunk[] {
  const fusedMap = new Map<
    string,
    { chunk: RetrievedChunk; rrfScore: number }
  >();

  for (const list of rankedLists) {
    for (let rank = 0; rank < list.length; rank++) {
      const chunk = list[rank];
      // Use ID or first 200 chars as deduplication key
      const key = chunk.id || chunk.text.slice(0, 200);

      const score = rrfScore(rank);
      const existing = fusedMap.get(key);

      if (existing) {
        existing.rrfScore += score;
      } else {
        fusedMap.set(key, { chunk, rrfScore: score });
      }
    }
  }

  // Sort by fused RRF score and return top K
  return Array.from(fusedMap.values())
    .sort((a, b) => b.rrfScore - a.rrfScore)
    .slice(0, topK)
    .map((item) => ({
      ...item.chunk,
      score: item.rrfScore,
    }));
}
