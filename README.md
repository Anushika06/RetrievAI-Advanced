# RetrievAI — Advanced RAG Document Intelligence

> Upload any PDF, `.txt`, or `.csv` document and chat with it instantly. Every answer is grounded in your document — zero hallucination, complete source citations.

![Next.js](https://img.shields.io/badge/Next.js-14-black?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?style=flat-square&logo=typescript)
![Groq](https://img.shields.io/badge/Groq-Llama_3.3-f55036?style=flat-square)
![Cohere](https://img.shields.io/badge/Cohere-Rerank_3-39594d?style=flat-square)
![Google Gemini](https://img.shields.io/badge/Gemini-Embeddings-orange?style=flat-square&logo=google)
![Qdrant](https://img.shields.io/badge/Qdrant-Cloud-purple?style=flat-square)

---

## Table of Contents

1. [Overview](#overview)
2. [Why Advanced RAG?](#why-advanced-rag)
3. [Architecture](#architecture)
4. [Architectural Decisions](#architectural-decisions)
5. [Chunking Strategy](#chunking-strategy)
6. [Evaluation](#evaluation)
7. [Experimental Features](#experimental-features)
8. [Performance Goals](#performance-goals)
9. [Fail-Open Resilience](#fail-open-resilience)
10. [Setup Instructions](#setup-instructions)
11. [Future Work](#future-work)

---

## Overview

RetrievAI is a full-stack Advanced Retrieval-Augmented Generation (RAG) application built on:

- **Next.js 14** (App Router) — single-repo full-stack TypeScript
- **Groq API** — Ultra-low latency inference using `llama-3.1-8b-instant` for intermediate reasoning and `llama-3.3-70b-versatile` for generation.
- **Google gemini-embedding-001** — 768-dimensional semantic embeddings (free)
- **Qdrant Cloud** — Dense Vector Retrieval
- **In-memory BM25** — Sparse Retrieval
- **Cohere AI** — Cross-encoder reranking
- **LangChain** — orchestration for chunking and prompt templating

The UI uses a custom "Obsidian Intelligence" design system with Three.js particle animations, glassmorphism panels, and real-time streaming responses.

---

## Why Advanced RAG?

Traditional RAG systems follow a simple:

Query
↓
Retrieve
↓
Generate

pipeline.

This often fails when:

- User terminology differs from document terminology
- Important chunks rank too low in retrieval
- Keyword search misses semantic matches
- Semantic search misses exact keywords

RetrievAI addresses these challenges through:

- MultiQuery Retrieval
- Hybrid Search (Dense + Sparse)
- Reciprocal Rank Fusion (RRF)
- Cross Encoder ReRanking
- Experimental HyDE
- Experimental Retrieval Judge

These techniques improve retrieval recall and ranking quality before answer generation.

---

## Architecture

### Advanced Retrieval Pipeline

```mermaid
graph LR

Q[User Query]

MQ[MultiQuery]

HY[HyDE]

RET[Hybrid Retrieval]

RRF[RRF Fusion]

RR[Cross Encoder ReRank]

GEN[Grounded Generation]

Q --> MQ
MQ --> HY
HY --> RET
RET --> RRF
RRF --> RR
RR --> GEN
```

### Ingestion Pipeline
```text
User uploads PDF / TXT / CSV
     |
     +-- [1] Parse ---- pdf-parse (PDF) / UTF-8 decode (TXT) / csv-parse/sync (CSV)
     |
     +-- [2] Chunk ---- RecursiveCharacterTextSplitter (chunkSize=1000, overlap=200)
     |                  Row-Group Chunking for CSV
     |
     +-- [3] Embed ---- gemini-embedding-001 (768 dims)
     |
     +-- [4] Store ---- Qdrant Cloud (Dense vectors)
```

### How Retrieval Works

- **MultiQuery**: Generates multiple retrieval-oriented query variants to improve recall when a single query may not match document terminology.
- **Hybrid Retrieval**: We execute both dense searches (Qdrant semantic embeddings) and sparse searches (in-memory BM25 exact keyword matching).
- **RRF**: Reciprocal Rank Fusion combines dense and sparse retrieval rankings without requiring score normalization, improving robustness across retrieval methods.
- **Cross-Encoder**: Cohere evaluates the contextual match between the original query and the merged documents, significantly prioritizing the most accurate text.

---

## Architectural Decisions

### Why Groq?

Groq provides extremely low-latency inference for intermediate RAG operations such as query expansion, HyDE generation, and retrieval judging.

### Why Gemini Embeddings?

The project originally indexed documents using `gemini-embedding-001`.

Retaining the same embedding model preserves vector-space consistency and avoids the need to re-embed all documents.

### Why Cohere Rerank?

Cross-encoder rerankers evaluate query-document pairs jointly and significantly improve retrieval precision compared to vector similarity alone.

---

## Chunking Strategy

**Algorithm:** `RecursiveCharacterTextSplitter` from LangChain

**Configuration:**
```text
chunkSize:    1000 characters
chunkOverlap: 200 characters
separators:   ["\n\n", "\n", ". ", " ", ""]
```

### CSV: Row-Group Chunking
CSVs use **Row-Group Chunking**: 50 rows per chunk, with headers explicitly injected into every single chunk block to retain structural meaning (e.g., `Name: Alice | Age: 30`).

---

## Evaluation

Retrieval quality is measured using:

- Recall@5
- Recall@10
- Mean Reciprocal Rank (MRR)

Experiments compare:

- Dense Retrieval
- Hybrid Retrieval
- MultiQuery
- HyDE
- ReRanking

The goal is to quantify which retrieval enhancements actually improve answer quality rather than relying on subjective observations.

*(Note: Evaluation framework currently under development.)*

---

## Experimental Features

The following modules are available for experimentation and benchmarking:

- **HyDE**: Generates a hypothetical answer document to bridge vocabulary mismatches between the user's query and the source document.
- **Retrieval Judge**: Evaluates whether retrieved chunks are likely to contain sufficient information before answer generation.
- **Corrective Retrieval**: Corrects or drops poorly matched contexts.

These modules are isolated from the default production path and can be enabled independently to evaluate their impact on retrieval quality.

---

## Performance Goals

Target Latencies:

| Stage | Target |
|---------|---------|
| MultiQuery | < 500ms |
| Retrieval | < 200ms |
| Reranker | < 500ms |
| Generation (TTFB) | < 1500ms |

The architecture prioritizes low latency while preserving retrieval quality through fail-open behavior and optional advanced retrieval enhancements.

---

## Fail-Open Resilience

The advanced pipeline heavily relies on intermediate LLM calls (MultiQuery, HyDE, Judge). To guarantee reliability, we utilize a strict **Fail-Open Policy**:
- Custom `safeParseArray` and `safeParseObject` wrappers handle malformed JSON.
- Request-level timeouts (`10000ms`) prevent network latency from blocking execution.

**Examples:**
- MultiQuery failure → use original query
- HyDE failure → skip HyDE retrieval
- Judge failure → continue generation
- JSON parsing failure → use safe fallback values

This ensures the system remains available even when intermediate LLM stages fail.

---

## Grounding Enforcement

The prompt enforces grounding with explicit rules:
- ONLY use information from the provided context.
- If not found: say "I couldn't find information about that..."
- Cite which part of the document your answer comes from (e.g., `Source: report.pdf | ~Page 3`).

---

## Setup Instructions

1. **Install dependencies:** 
   ```bash
   npm install --legacy-peer-deps
   ```
2. **Configure environment:** 
   ```bash
   cp .env.example .env
   ```
3. **Add API keys to `.env`:**
   - **Google AI Studio**: For embeddings
   - **Qdrant Cloud**: For the vector database
   - **Groq API**: For lightning-fast LLM inference
   - **Cohere AI**: For cross-encoder reranking
4. **Run locally:** 
   ```bash
   npm run dev
   ```

---

## Future Work

- Offline Retrieval Evaluation Framework
- Golden Dataset Benchmarking
- Recall@K Measurement
- Retrieval Experiment Tracking
- Sub-Query Decomposition
- Full Corrective RAG
- Adaptive Chunking Strategies
