import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { rewriteQuery } from "./01_queryRewriter";
import { generateMultipleQueries } from "./02_multiQueryGenerator";
import { generateHypotheticalDocument } from "./03_hydeGenerator";
import { hybridRetrieve } from "./04_hybridRetriever";
import { rerankWithCrossEncoder } from "./05_crossEncoderReranker";
import { judgeRelevance } from "./06_relevanceJudge";
import { compressContext } from "./07_contextCompressor";
import { checkHallucination } from "./08_hallucinationChecker";

export interface PipelineResult {
  answer: string;
  sources: Array<{
    text: string;
    metadata: Record<string, unknown>;
    score: number;
  }>;
  rewrittenQuery: string;
  relevanceScore: number;
  isFaithful: boolean;
  unsupportedClaims: string[];
  confidenceScore: number;
  pipelineTrace: {
    originalQuery: string;
    rewrittenQuery: string;
    multiQueries: string[];
    chunksRetrieved: number;
    chunksAfterRerank: number;
    tokensInContext: number;
  };
}

const GENERATION_SYSTEM_PROMPT = `You are a precise document assistant. Your ONLY job is to answer 
questions based on the document excerpts provided to you below as context.

Rules you must follow strictly:
1. ONLY use information from the provided context to answer. Do not use any outside knowledge.
2. If the answer cannot be found in the context, say exactly: "I couldn't find information 
   about that in the uploaded document."
3. When answering, briefly indicate which part of the document your answer comes from 
   (e.g., "According to the document..." or "The document mentions on page ~X...").
4. Be concise but complete. Do not pad your answer.
5. Never make up facts, statistics, names, or figures not present in the context.

--- DOCUMENT CONTEXT ---
{{CONTEXT_BLOCKS}}
--- END CONTEXT ---

Answer the user's question using only the above context.`;

function createGenerator(): ChatGoogleGenerativeAI {
  return new ChatGoogleGenerativeAI({
    apiKey: process.env.GOOGLE_API_KEY,
    model: "gemini-2.5-flash",
    temperature: 0.1,
    maxOutputTokens: 1024,
  });
}

/** Approximate token count — ~4 chars/token for English text */
function countTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export async function runAdvancedPipeline(
  originalQuery: string,
  collectionId: string,
  allDocumentChunks: string[]
): Promise<PipelineResult> {
  console.log("[pipeline] ── Starting advanced RAG pipeline ──");
  console.log(`[pipeline] Original query: "${originalQuery}"`);

  // ── Layer 1: Query Rewriting ─────────────────────────────────
  console.log("[pipeline] Layer 1: Rewriting query...");
  const rewrittenQuery = await rewriteQuery(originalQuery);
  console.log(`[pipeline] Rewritten query: "${rewrittenQuery}"`);

  // ── Layer 2: Multi-Query Generation ──────────────────────────
  console.log("[pipeline] Layer 2: Generating multi-queries...");
  const multiQueries = await generateMultipleQueries(rewrittenQuery);
  console.log(`[pipeline] Generated ${multiQueries.length} alternative queries`);

  // ── Layer 3: HyDE (Hypothetical Document Embedding) ──────────
  console.log("[pipeline] Layer 3: Generating hypothetical document...");
  const hydeDoc = await generateHypotheticalDocument(rewrittenQuery);

  // Add the HyDE document and the rewritten query to the search queries
  const allSearchQueries = [...multiQueries, hydeDoc, rewrittenQuery];
  const uniqueQueries = Array.from(new Set(allSearchQueries));
  console.log(`[pipeline] Total unique search queries: ${uniqueQueries.length}`);

  // ── Layer 4: Hybrid Retrieval ────────────────────────────────
  console.log("[pipeline] Layer 4: Running hybrid retrieval...");
  const hybridResults = await hybridRetrieve(
    uniqueQueries,
    collectionId,
    allDocumentChunks,
    20
  );
  console.log(`[pipeline] Retrieved ${hybridResults.length} chunks via hybrid search`);

  if (hybridResults.length === 0) {
    return {
      answer:
        "I couldn't find any relevant information in the uploaded document to answer your question.",
      sources: [],
      rewrittenQuery,
      relevanceScore: 0,
      isFaithful: true,
      unsupportedClaims: [],
      confidenceScore: 0,
      pipelineTrace: {
        originalQuery,
        rewrittenQuery,
        multiQueries,
        chunksRetrieved: 0,
        chunksAfterRerank: 0,
        tokensInContext: 0,
      },
    };
  }

  // ── Layer 5: Cross-Encoder Reranking ─────────────────────────
  console.log("[pipeline] Layer 5: Reranking with cross-encoder...");
  const reranked = await rerankWithCrossEncoder(
    rewrittenQuery,
    hybridResults.map((r) => ({ text: r.text, metadata: r.metadata })),
    5
  );
  console.log(`[pipeline] Top ${reranked.length} chunks after reranking`);

  // ── Layer 6: Relevance Judgment ──────────────────────────────
  console.log("[pipeline] Layer 6: Judging relevance...");
  const relevanceJudgment = await judgeRelevance(
    rewrittenQuery,
    reranked.map((r) => ({ text: r.text }))
  );
  console.log(
    `[pipeline] Relevance score: ${relevanceJudgment.score}/10 — ${relevanceJudgment.reason}`
  );

  if (!relevanceJudgment.shouldProceed) {
    return {
      answer: `The retrieved context doesn't appear to contain sufficient information to answer your question (relevance score: ${relevanceJudgment.score}/10). Reason: ${relevanceJudgment.reason}`,
      sources: reranked.map((r) => ({
        text: r.text,
        metadata: r.metadata,
        score: r.relevanceScore,
      })),
      rewrittenQuery,
      relevanceScore: relevanceJudgment.score,
      isFaithful: true,
      unsupportedClaims: [],
      confidenceScore: relevanceJudgment.score / 10,
      pipelineTrace: {
        originalQuery,
        rewrittenQuery,
        multiQueries,
        chunksRetrieved: hybridResults.length,
        chunksAfterRerank: reranked.length,
        tokensInContext: 0,
      },
    };
  }

  // ── Layer 7: Context Compression ─────────────────────────────
  console.log("[pipeline] Layer 7: Compressing context...");
  const compressed = await compressContext(
    rewrittenQuery,
    reranked.map((r) => ({
      text: r.text,
      metadata: r.metadata,
      relevanceScore: r.relevanceScore,
    }))
  );

  const contextBlocks = compressed
    .map((c, i) => {
      const source =
        (c.metadata?.source as string) ?? "unknown";
      const page =
        (c.metadata?.pageApprox as number) ?? "?";
      return `[${i + 1}] Source: ${source} | ~Page ${page}\n"${c.compressedText}"`;
    })
    .join("\n\n");

  const tokensInContext = countTokens(contextBlocks);
  console.log(
    `[pipeline] Compressed to ${compressed.length} chunks, ${tokensInContext} tokens`
  );

  // ── Generation ───────────────────────────────────────────────
  console.log("[pipeline] Generating answer...");
  const generator = createGenerator();
  const systemPromptWithContext = GENERATION_SYSTEM_PROMPT.replace(
    "{{CONTEXT_BLOCKS}}",
    contextBlocks
  );

  const genResponse = await generator.invoke([
    { role: "system", content: systemPromptWithContext },
    { role: "user", content: originalQuery },
  ]);

  const answer =
    typeof genResponse.content === "string"
      ? genResponse.content.trim()
      : genResponse.content
          .map((c) => ("text" in c ? c.text : ""))
          .join("")
          .trim();

  // ── Layer 8: Hallucination Check ─────────────────────────────
  console.log("[pipeline] Layer 8: Checking for hallucinations...");
  const hallucinationCheck = await checkHallucination(answer, contextBlocks);
  console.log(
    `[pipeline] Faithful: ${hallucinationCheck.isFaithful} | Confidence: ${hallucinationCheck.confidence}`
  );
  if (hallucinationCheck.unsupportedClaims.length > 0) {
    console.warn(
      "[pipeline] Unsupported claims:",
      hallucinationCheck.unsupportedClaims
    );
  }

  console.log("[pipeline] ── Pipeline complete ──");

  return {
    answer,
    sources: reranked.map((r) => ({
      text: r.text,
      metadata: r.metadata,
      score: r.relevanceScore,
    })),
    rewrittenQuery,
    relevanceScore: relevanceJudgment.score,
    isFaithful: hallucinationCheck.isFaithful,
    unsupportedClaims: hallucinationCheck.unsupportedClaims,
    confidenceScore: hallucinationCheck.confidence,
    pipelineTrace: {
      originalQuery,
      rewrittenQuery,
      multiQueries,
      chunksRetrieved: hybridResults.length,
      chunksAfterRerank: reranked.length,
      tokensInContext,
    },
  };
}
