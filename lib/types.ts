export interface RetrievedChunk {
  id?: string;
  text: string;
  metadata: Record<string, unknown>;
  score?: number;
}

export interface StageTrace {
  stage: string;
  latencyMs: number;
  candidatesRetrieved?: number;
  candidatesKept?: number;
  tokenCount?: number;
  confidence?: number;
  error?: string;
}

export interface PipelineTrace {
  originalQuery: string;
  stages: StageTrace[];
  totalLatencyMs: number;
}

export interface PipelineResult {
  answer: string;
  sources: RetrievedChunk[];
  trace: PipelineTrace;
}
