import { generateMultipleQueries } from "./lib/retrieval/multiQuery";
import { hybridRetrieve } from "./lib/retrieval/hybridRetriever";
import { fuseResultsRRF } from "./lib/retrieval/rrfFusion";
import { rerankWithCrossEncoder } from "./lib/retrieval/reranker";
import { buildPrompt } from "./lib/generation/promptBuilder";
import { generateGroundedAnswer, generateGroundedAnswerStream } from "./lib/generation/generator";
import { generateHypotheticalDocument } from "./lib/experimental/hyde";
import { judgeRelevance } from "./lib/experimental/judge";

import { config } from "dotenv";
config({ path: ".env" });

async function runTests() {
  console.log("=== 1. MultiQuery ===");
  try {
    const queries = await generateMultipleQueries("What is AI?");
    console.log("MultiQuery output:", queries);
  } catch (e) {
    console.error("MultiQuery Bug:", e);
  }

  console.log("\n=== 2. HyDE ===");
  try {
    const hyde = await generateHypotheticalDocument("What is AI?");
    console.log("HyDE output:", hyde);
  } catch (e) {
    console.error("HyDE Bug:", e);
  }

  console.log("\n=== 3. Retrieval (Mock) ===");
  const mockDense = [
    { text: "Artificial Intelligence is intelligence demonstrated by machines.", metadata: { source: "ai_doc.pdf", pageApprox: 1 }, rank: 0 },
    { text: "Machine learning is a subset of AI.", metadata: { source: "ml_doc.pdf", pageApprox: 2 }, rank: 1 }
  ];
  const mockSparse = [
    { text: "Artificial Intelligence is intelligence demonstrated by machines.", metadata: {}, rank: 0 }
  ];
  console.log("Mock Dense:", mockDense);

  console.log("\n=== 4. RRF Fusion ===");
  let fused: any[] = [];
  try {
    fused = fuseResultsRRF([mockDense], [mockSparse], 5);
    console.log("RRF Output:", fused);
    console.log("Validation: hasText:", !!fused[0]?.text, "hasMetadata:", !!fused[0]?.metadata?.source);
  } catch (e) {
    console.error("RRF Bug:", e);
  }

  console.log("\n=== 5. Reranker ===");
  let reranked: any[] = [];
  try {
    reranked = await rerankWithCrossEncoder("What is AI?", fused.map(f => ({ text: f.text, metadata: f.metadata })), 5);
    console.log("Reranker Output:", reranked);
    console.log("Validation: hasText:", !!reranked[0]?.text, "hasMetadata:", !!reranked[0]?.metadata?.source);
  } catch (e) {
    console.error("Reranker Bug:", e);
  }

  console.log("\n=== 6. Judge ===");
  try {
    const judgment = await judgeRelevance("What is AI?", reranked);
    console.log("Judge Output:", judgment);
  } catch (e) {
    console.error("Judge Bug:", e);
  }

  console.log("\n=== 7. Prompt Builder ===");
  let prompt = "";
  try {
    prompt = buildPrompt(reranked);
    console.log("Prompt preview:", prompt.slice(0, 200) + "...");
    console.log("Validation: contains source citation?", prompt.includes("Source: ai_doc.pdf"));
  } catch (e) {
    console.error("Prompt Builder Bug:", e);
  }

  console.log("\n=== 8. Generation ===");
  try {
    const answer = await generateGroundedAnswer("What is AI?", prompt);
    console.log("Generation output:", answer);
  } catch (e) {
    console.error("Generation Bug:", e);
  }

  console.log("\n=== 9. Streaming ===");
  try {
    const stream = await generateGroundedAnswerStream("What is AI?", prompt);
    const reader = stream.getReader();
    let count = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      count++;
    }
    console.log("Streaming successful, chunks received:", count);
  } catch (e) {
    console.error("Streaming Bug:", e);
  }
}

runTests().then(() => console.log("Done"));
