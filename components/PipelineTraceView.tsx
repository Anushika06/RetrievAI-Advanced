import React, { useState } from "react";
import { PipelineTrace } from "@/lib/types";

export default function PipelineTraceView({ trace }: { trace: PipelineTrace }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="mt-2 w-full max-w-[400px] border border-indigo-500/20 rounded-lg overflow-hidden font-dm-sans bg-[#0A0F1A]">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-3 py-2 bg-indigo-500/10 hover:bg-indigo-500/20 transition-colors text-xs font-medium text-indigo-300"
      >
        <div className="flex items-center gap-2">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
          </svg>
          <span>Pipeline Trace ({trace.totalLatencyMs}ms)</span>
        </div>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ transform: isOpen ? "rotate(180deg)" : "rotate(0deg)", transition: "transform 0.2s" }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {isOpen && (
        <div className="px-3 py-2 border-t border-indigo-500/10">
          <div className="flex flex-col gap-2 text-xs text-slate-400">
            {trace.stages.map((stage, idx) => (
              <div key={idx} className="flex flex-col border-b border-white/5 pb-1 last:border-0 last:pb-0">
                <div className="flex justify-between items-center text-slate-300">
                  <span className="font-medium capitalize">{stage.stage}</span>
                  <span className="text-indigo-400">{stage.latencyMs}ms</span>
                </div>
                {stage.candidatesRetrieved !== undefined && (
                  <div className="flex justify-between items-center mt-0.5">
                    <span>Candidates retrieved:</span>
                    <span>{stage.candidatesRetrieved}</span>
                  </div>
                )}
                {stage.candidatesKept !== undefined && (
                  <div className="flex justify-between items-center mt-0.5">
                    <span>Candidates kept:</span>
                    <span>{stage.candidatesKept}</span>
                  </div>
                )}
                {stage.confidence !== undefined && (
                  <div className="flex justify-between items-center mt-0.5">
                    <span>Confidence:</span>
                    <span>{stage.confidence === 1 ? "HIGH" : "LOW"}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
