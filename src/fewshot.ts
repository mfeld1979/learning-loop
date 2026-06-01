import { cosine } from "./embeddings.ts";
import type { TrainingStore } from "./store.ts";
import type { TrainingExample, Workspace } from "./types.ts";

export interface Retrieved {
  example: TrainingExample;
  similarity: number;
}

/**
 * Retrieve the top-K most relevant training examples for a query embedding.
 *
 * Ranking blends semantic similarity with the example's quality score, so
 * examples that have led to good outcomes are preferred and low-quality ones
 * fade out of the few-shot set over time.
 *
 * Workspace acts as a hard boundary: private examples never inform business
 * classification, and vice versa.
 */
export function retrieve(
  store: TrainingStore,
  queryEmbedding: number[],
  workspace: Workspace,
  k = 5,
): Retrieved[] {
  return store
    .forWorkspace(workspace)
    .map((example) => ({
      example,
      similarity: cosine(queryEmbedding, example.embedding),
    }))
    .filter((r) => r.similarity > 0)
    .sort(
      (a, b) =>
        b.similarity * b.example.qualityScore -
        a.similarity * a.example.qualityScore,
    )
    .slice(0, k);
}
