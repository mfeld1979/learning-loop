/**
 * Embeddings — a deterministic, offline STAND-IN for a real embedding API.
 *
 * The whole loop only needs two things from an embedding layer:
 *   embed(text) -> vector        (similar texts -> similar vectors)
 *   cosine(a, b) -> similarity   (-1..1)
 *
 * Here `embed` is a hashed bag-of-words so the demo runs with no API key and
 * no network. In production, replace `embed` with a call to a real model
 * (Voyage, OpenAI text-embedding-3, …) — the rest of the code is unchanged.
 */

const DIM = 64;

const STOPWORDS = new Set([
  "the", "and", "for", "with", "about", "that", "this", "from", "into",
  "your", "our", "are", "was", "new", "its", "then", "than", "before", "by",
]);

function tokenize(text: string): string[] {
  const matches = text.toLowerCase().normalize("NFKD").match(/\p{L}+/gu);
  return (matches ?? []).filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

/** FNV-1a — a small, fast, dependency-free string hash. */
function hash(token: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Hashed bag-of-words, L2-normalized. Real provider would return a dense vector. */
export function embed(text: string): number[] {
  const v = new Array(DIM).fill(0);
  for (const token of tokenize(text)) {
    v[hash(token) % DIM] += 1;
  }
  let norm = 0;
  for (const x of v) norm += x * x;
  norm = Math.sqrt(norm) || 1;
  return v.map((x) => x / norm);
}

/** Cosine similarity of two equal-length vectors. */
export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot; // inputs are already normalized
}
