import { RetrievedChunk } from "../lib/types";

export function calculateRecallAtK(
  retrievedChunks: RetrievedChunk[],
  expectedChunks: string[],
  k: number
): number {
  if (expectedChunks.length === 0) return 1; // trivially fully recalled
  
  const topK = retrievedChunks.slice(0, k);
  let hits = 0;
  
  for (const expected of expectedChunks) {
    const isFound = topK.some(
      (chunk) =>
        chunk.text.includes(expected) ||
        (chunk.id && chunk.id === expected)
    );
    if (isFound) hits++;
  }
  
  return hits / expectedChunks.length;
}

export function calculateMRR(
  retrievedChunks: RetrievedChunk[],
  expectedChunks: string[]
): number {
  if (expectedChunks.length === 0) return 0;

  for (let i = 0; i < retrievedChunks.length; i++) {
    const chunk = retrievedChunks[i];
    const isExpected = expectedChunks.some(
      (expected) =>
        chunk.text.includes(expected) ||
        (chunk.id && chunk.id === expected)
    );
    if (isExpected) {
      return 1 / (i + 1);
    }
  }
  
  return 0;
}
