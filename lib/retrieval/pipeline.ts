import { PipelineResult, StageTrace, RetrievedChunk } from "../types";
import { generateMultiQuery } from "./multiQuery";
import { hybridRetrieve } from "./hybridRetriever";
import { CohereReranker } from "./reranker";
import { judgeRetrieval } from "./retrievalJudge";
import { generateHypotheticalDocument } from "./hydeGenerator";
import { buildPromptContext, Message } from "../generation/promptBuilder";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

export interface PipelineOptions {
  enableMultiQuery?: boolean;
  enableReranker?: boolean;
  enableBM25?: boolean;
  enableJudge?: boolean;
  enableHyDE?: boolean;
}

export async function runAdvancedPipeline(
  originalQuery: string,
  collectionId: string,
  allDocumentChunks: RetrievedChunk[],
  history: Message[] = [],
  options: PipelineOptions = {}
): Promise<PipelineResult> {
  const tStart = performance.now();
  const stages: StageTrace[] = [];

  const {
    enableMultiQuery = true,
    enableReranker = true,
    enableBM25 = false,
    enableJudge = false,
    enableHyDE = false,
  } = options;

  let searchQueries = [originalQuery];

  // 1. MultiQuery + Translation
  if (enableMultiQuery) {
    const t0 = performance.now();
    searchQueries = await generateMultiQuery(originalQuery);
    stages.push({
      stage: "multiQuery",
      latencyMs: Math.round(performance.now() - t0),
      candidatesRetrieved: searchQueries.length,
    });
  }

  // 2. Optional HyDE
  if (enableHyDE) {
    const t0 = performance.now();
    const hydeDoc = await generateHypotheticalDocument(originalQuery);
    searchQueries.push(hydeDoc);
    stages.push({
      stage: "hyde",
      latencyMs: Math.round(performance.now() - t0),
    });
  }

  // 3. Hybrid Retrieval (+ RRF Fusion internally)
  const t1 = performance.now();
  const retrievedChunks = await hybridRetrieve(
    searchQueries,
    collectionId,
    allDocumentChunks,
    enableBM25,
    20 // retrieve up to 20
  );
  stages.push({
    stage: "hybridRetrieval",
    latencyMs: Math.round(performance.now() - t1),
    candidatesRetrieved: retrievedChunks.length,
  });

  if (retrievedChunks.length === 0) {
    return {
      answer: "I couldn't find any relevant information in the uploaded document to answer your question.",
      sources: [],
      trace: {
        originalQuery,
        stages,
        totalLatencyMs: Math.round(performance.now() - tStart),
      },
    };
  }

  // 4. Cross Encoder ReRanking
  let finalChunks = retrievedChunks;
  if (enableReranker) {
    const t2 = performance.now();
    const reranker = new CohereReranker();
    finalChunks = await reranker.rerank(originalQuery, retrievedChunks, 5);
    stages.push({
      stage: "reranker",
      latencyMs: Math.round(performance.now() - t2),
      candidatesRetrieved: retrievedChunks.length,
      candidatesKept: finalChunks.length,
    });
  } else {
    finalChunks = finalChunks.slice(0, 5);
  }

  // 5. Retrieval Judge (Optional)
  if (enableJudge) {
    const t3 = performance.now();
    const judgeResult = await judgeRetrieval(originalQuery, finalChunks);
    stages.push({
      stage: "judge",
      latencyMs: Math.round(performance.now() - t3),
      confidence: judgeResult.confidence === "HIGH_CONFIDENCE" ? 1 : 0,
      error: judgeResult.reason, 
    });
  }

  // Source Text Preservation Validation
  for (const chunk of finalChunks) {
    if (!chunk.text || chunk.text.trim() === "") {
      console.error(`[Validation] Missing text in chunk id: ${chunk.id || 'unknown'}`);
    }
  }

  // 6. Generation (Gemini 2.5 Flash)
  const t4 = performance.now();
  const { systemInstruction, userMessage } = buildPromptContext(finalChunks, history);
  
  const model = new ChatGoogleGenerativeAI({
    apiKey: process.env.GOOGLE_API_KEY,
    model: "gemini-2.5-flash",
    temperature: 0.1,
    maxOutputTokens: 1024,
  });

  const response = await model.invoke([
    { role: "system", content: systemInstruction },
    { role: "user", content: userMessage },
  ]);

  const answer = typeof response.content === "string" 
    ? response.content.trim() 
    : response.content.map(c => ("text" in c ? c.text : "")).join("").trim();

  stages.push({
    stage: "generation",
    latencyMs: Math.round(performance.now() - t4),
  });

  return {
    answer,
    sources: finalChunks,
    trace: {
      originalQuery,
      stages,
      totalLatencyMs: Math.round(performance.now() - tStart),
    },
  };
}
