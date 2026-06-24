import { NextRequest, NextResponse } from "next/server";
import { retrieveChunks } from "@/lib/vectorStore";
import {
  runAdvancedPipeline,
  PipelineResult,
} from "@/lib/pipeline/orchestrator";

interface ChatRequestBody {
  question: string;
  collectionId: string;
  useAdvancedPipeline?: boolean;
}

/**
 * POST /api/chat
 *
 * When `useAdvancedPipeline` is true (default), runs the full 7-layer
 * advanced retrieval pipeline. Otherwise falls back to the basic
 * retrieve-then-generate flow for backwards compatibility.
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    let body: ChatRequestBody;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400 }
      );
    }

    const { question, collectionId, useAdvancedPipeline = true } = body;

    if (!question || typeof question !== "string" || !question.trim()) {
      return NextResponse.json(
        { error: "A non-empty 'question' string is required." },
        { status: 400 }
      );
    }

    if (
      !collectionId ||
      typeof collectionId !== "string" ||
      !collectionId.trim()
    ) {
      return NextResponse.json(
        { error: "'collectionId' is required." },
        { status: 400 }
      );
    }

    // ── Advanced Pipeline Path ───────────────────────────────────
    if (useAdvancedPipeline) {
      // Fetch all chunks from the collection to supply to the BM25 sparse index
      const allChunks = await retrieveChunks(
        question.trim(),
        collectionId,
        100
      );

      const allDocumentChunks = allChunks.map((c) => c.pageContent);

      const result: PipelineResult = await runAdvancedPipeline(
        question.trim(),
        collectionId,
        allDocumentChunks
      );

      return NextResponse.json(result, { status: 200 });
    }

    // ── Legacy Path (basic RAG) ──────────────────────────────────
    const { generateGroundedAnswerStream } = await import("@/lib/generation/generator");
    const { buildPrompt } = await import("@/lib/generation/promptBuilder");

    const chunks = await retrieveChunks(question.trim(), collectionId, 5);

    if (chunks.length === 0) {
      return NextResponse.json(
        { error: "No relevant content found." },
        { status: 404 }
      );
    }

    const systemPromptWithContext = buildPrompt(chunks.map(c => ({ text: c.pageContent, metadata: c.metadata })));
    const stream = await generateGroundedAnswerStream(question.trim(), systemPromptWithContext);

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Accel-Buffering": "no",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[/api/chat] Error:", message);

    return NextResponse.json(
      { error: `Chat processing failed: ${message}` },
      { status: 500 }
    );
  }
}
