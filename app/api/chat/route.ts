import { NextRequest, NextResponse } from "next/server";
import { retrieveChunks } from "@/lib/vectorStore";
import { runAdvancedPipeline } from "@/lib/retrieval/pipeline";

interface ChatRequestBody {
  question: string;
  collectionId: string;
  useAdvancedPipeline?: boolean;
  options?: Record<string, boolean>;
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

      const allDocumentChunks = allChunks.map((c) => ({
        id: c.metadata?.id as string | undefined,
        text: c.pageContent,
        metadata: c.metadata as Record<string, unknown>
      }));

      const result = await runAdvancedPipeline(
        question.trim(),
        collectionId,
        allDocumentChunks,
        [], // history not sent yet
        body.options || {}
      );

      return NextResponse.json(result, { status: 200 });
    }

    // ── Legacy Path (basic RAG) ──────────────────────────────────
    const { generateGroundedAnswer } = await import("@/lib/generator");

    const chunks = await retrieveChunks(question.trim(), collectionId, 5);

    if (chunks.length === 0) {
      return NextResponse.json(
        { error: "No relevant content found." },
        { status: 404 }
      );
    }

    const stream = await generateGroundedAnswer(question.trim(), chunks);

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
