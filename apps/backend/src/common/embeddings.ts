/**
 * Deterministic placeholder embeddings for `ai_knowledge_chunks` and
 * `ai_feedback_memory` until the real LLM gateway (pgvector RAG) is wired.
 *
 * Produces a stable 1536-dim `number[]` from any input text so the NOT NULL
 * `vector(1536)` columns are always satisfiable and cosine queries remain
 * deterministic within a tenant. This is a stand-in, NOT a semantic embedding.
 */

const DIMENSIONS = 1536;

/** FNV-1a 32-bit hash — stable across processes and platforms. */
function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function placeholderEmbedding(text: string, dimensions: number = DIMENSIONS): number[] {
  const seed = hashString(text) || 1;
  const vector = new Array<number>(dimensions);
  for (let i = 0; i < dimensions; i += 1) {
    // Deterministic pseudo-random value in a narrow band, spread across dims.
    const x = Math.sin(seed * (i + 1) * 0.6180339887) + Math.cos(seed * (i + 1) * 0.3819660113);
    vector[i] = x * 0.05;
  }
  return vector;
}

/** Convenience for storing a normalized unit vector for cosine similarity. */
export function normalizedPlaceholderEmbedding(text: string, dimensions: number = DIMENSIONS): number[] {
  const v = placeholderEmbedding(text, dimensions);
  const norm = Math.sqrt(v.reduce((sum, x) => sum + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

export const EMBEDDING_DIMENSIONS = DIMENSIONS;
