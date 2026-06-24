import { generateMultipleQueries } from "../retrieval/multiQuery";
import { hybridRetrieve } from "../retrieval/hybridRetriever";
import { fuseResultsRRF } from "../retrieval/rrfFusion";
import { rerankWithCrossEncoder } from "../retrieval/reranker";
import { buildPrompt } from "../generation/promptBuilder";
import { generateGroundedAnswer } from "../generation/generator";

import { generateHypotheticalDocument } from "../experimental/hyde";
import { judgeRelevance } from "../experimental/judge";
import { correctiveRetrieve } from "../experimental/correctiveRetrieval";

export interface ExperimentalToggles {
  enableHyDE: boolean;
  enableJudge: boolean;
  enableCorrectiveRetrieval: boolean;
  enableBM25: boolean;
}

export interface PipelineResult {
  answer: string;
  sources: Array<{
    text: string;
    metadata: Record<string, unknown>;
    score: number;
  }>;
  pipelineTrace: {
    originalQuery: string;
    multiQueries: string[];
    chunksRetrieved: number;
    chunksAfterFusion: number;
    chunksAfterRerank: number;
  };
}

/**
 * Validation logger to ensure chunks and metadata survive stages
 */
function logValidation(stage: string, chunks: Array<{ text: string; metadata?: Record<string, unknown> }>) {
  console.log(`[Validation: ${stage}]`, {
    stage,
    chunkCount: chunks.length,
    hasText: chunks.length > 0 ? Boolean(chunks[0].text) : false,
    textLength: chunks.length > 0 ? chunks[0].text?.length : 0,
    hasMetadata: chunks.length > 0 ? Boolean(chunks[0].metadata && Object.keys(chunks[0].metadata).length > 0) : false
  });
}

export async function runAdvancedPipeline(
  originalQuery: string,
  collectionId: string,
  allDocumentChunks: string[],
  toggles: ExperimentalToggles = {
    enableHyDE: false,
    enableJudge: false,
    enableCorrectiveRetrieval: false,
    enableBM25: true
  }
): Promise<PipelineResult> {
  console.log("[pipeline] ── Starting streamlined RAG pipeline ──");
  console.log(`[pipeline] Original query: "${originalQuery}"`);

  // 1. MultiQuery & Translation
  console.log("[pipeline] Generating multi-queries...");
  const multiQueries = await generateMultipleQueries(originalQuery);
  const searchQueries = [...multiQueries, originalQuery];

  // (Experimental) HyDE
  if (toggles.enableHyDE) {
    console.log("[pipeline] Generating hypothetical document (HyDE)...");
    const hydeDoc = await generateHypotheticalDocument(originalQuery);
    if (hydeDoc) searchQueries.push(hydeDoc);
  }

  const uniqueQueries = Array.from(new Set(searchQueries));
  console.log(`[pipeline] Unique search queries: ${uniqueQueries.length}`);

  // 2. Hybrid Retrieval (Dense + Sparse)
  console.log("[pipeline] Running hybrid retrieval...");
  const { denseLists, sparseLists } = await hybridRetrieve(
    uniqueQueries,
    collectionId,
    allDocumentChunks,
    20,
    toggles.enableBM25
  );

  const flatDense = denseLists.flat();
  logValidation("Post-Retrieval (Dense)", flatDense);

  // 3. RRF Fusion
  console.log("[pipeline] Fusing results with RRF...");
  const fusedResults = fuseResultsRRF(denseLists, sparseLists, 20);
  logValidation("Post-Fusion", fusedResults);

  if (fusedResults.length === 0) {
    return {
      answer: "I couldn't find any relevant information in the uploaded document to answer your question.",
      sources: [],
      pipelineTrace: {
        originalQuery,
        multiQueries,
        chunksRetrieved: 0,
        chunksAfterFusion: 0,
        chunksAfterRerank: 0,
      },
    };
  }

  // 4. Cross Encoder ReRanking
  console.log("[pipeline] Reranking with cross-encoder...");
  const reranked = await rerankWithCrossEncoder(
    originalQuery,
    fusedResults.map((r) => ({ text: r.text, metadata: r.metadata })),
    5
  );
  logValidation("Post-Rerank", reranked);

  let finalChunks = reranked;

  // (Experimental) Retrieval Judge
  if (toggles.enableJudge) {
    console.log("[pipeline] Judging relevance...");
    const judgment = await judgeRelevance(originalQuery, reranked);
    console.log(`[pipeline] Relevance score: ${judgment.score}/10`);
    // Pass-through even if low score, or implement early exit
  }

  // (Experimental) Corrective Retrieval
  if (toggles.enableCorrectiveRetrieval) {
    console.log("[pipeline] Running corrective retrieval...");
    finalChunks = await correctiveRetrieve(originalQuery, finalChunks);
  }

  // 5. Prompt Builder
  console.log("[pipeline] Building prompt...");
  const systemPromptWithContext = buildPrompt(finalChunks);
  logValidation("Prompt Builder Input", finalChunks);

  // 6. Generation
  console.log("[pipeline] Generating final answer...");
  const answer = await generateGroundedAnswer(originalQuery, systemPromptWithContext);

  console.log("[pipeline] ── Pipeline complete ──");

  return {
    answer,
    sources: finalChunks.map((r) => ({
      text: r.text,
      metadata: r.metadata,
      score: r.relevanceScore || 0,
    })),
    pipelineTrace: {
      originalQuery,
      multiQueries,
      chunksRetrieved: flatDense.length, // approximation
      chunksAfterFusion: fusedResults.length,
      chunksAfterRerank: finalChunks.length,
    },
  };
}
