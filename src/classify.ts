import { embed } from "./embeddings.ts";
import { retrieve, type Retrieved } from "./fewshot.ts";
import type { TrainingStore } from "./store.ts";
import type { Category, InboxItem, Suggestion } from "./types.ts";

const CATEGORIES: Category[] = ["Task", "Idea", "Meeting", "Content", "Other"];

/**
 * The prompt a REAL model would receive: instructions + retrieved examples as
 * few-shots + the new item. This is what makes the system "learn your style"
 * without any fine-tuning — the examples come from your own past corrections.
 *
 * The demo doesn't call a model; `classify()` below stands in for it. But this
 * is exactly the string you'd send to Claude/GPT in production.
 */
export function buildPrompt(item: InboxItem, shots: Retrieved[]): string {
  const header = [
    "Classify the item into one of:",
    `  ${CATEGORIES.join(", ")}.`,
    "Answer with the category and a confidence 0..1.",
    "",
    "Examples of how THIS user classifies (most similar first):",
  ];
  const examples = shots.map(
    (s, i) =>
      `  ${i + 1}. "${s.example.inputText}" -> ${s.example.expectedCategory}`,
  );
  return [
    ...header,
    ...(examples.length ? examples : ["  (none yet — first items of this kind)"]),
    "",
    `New item: "${item.text}"`,
  ].join("\n");
}

/**
 * Produce a suggestion for an item. Two mechanisms, in order:
 *
 *   1) Rule pre-pass (deterministic): if a confident learned rule matches the
 *      sender, short-circuit — no model call needed (cheaper, consistent).
 *   2) Few-shot vote: retrieve similar past examples and let them vote,
 *      weighted by similarity × quality. This stands in for the LLM call that
 *      `buildPrompt()` would drive.
 */
export function classify(store: TrainingStore, item: InboxItem, k = 5): Suggestion {
  const rule = store.matchRule(item);
  if (rule) {
    rule.timesApplied += 1;
    return {
      category: rule.category,
      confidence: rule.confidence,
      via: "rule",
      usedExampleIds: [],
      ruleId: rule.id,
    };
  }

  const shots = retrieve(store, embed(item.text), item.workspace, k);
  if (shots.length === 0) {
    return { category: "Other", confidence: 0.3, via: "prior", usedExampleIds: [] };
  }

  const weightByCategory = new Map<Category, number>();
  const maxSimByCategory = new Map<Category, number>();
  let totalWeight = 0;
  for (const { example, similarity } of shots) {
    const weight = similarity * example.qualityScore;
    const cat = example.expectedCategory;
    weightByCategory.set(cat, (weightByCategory.get(cat) ?? 0) + weight);
    maxSimByCategory.set(cat, Math.max(maxSimByCategory.get(cat) ?? 0, similarity));
    totalWeight += weight;
  }

  let best: Category = "Other";
  let bestWeight = 0;
  for (const [cat, w] of weightByCategory) if (w > bestWeight) ((best = cat), (bestWeight = w));

  const agreement = totalWeight > 0 ? bestWeight / totalWeight : 0;
  const confidence = Math.max(0, Math.min(1, agreement * (maxSimByCategory.get(best) ?? 0)));

  const usedExampleIds = shots
    .filter((s) => s.example.expectedCategory === best)
    .map((s) => s.example.id);
  store.markUsed(usedExampleIds);

  return { category: best, confidence, via: "few-shot", usedExampleIds };
}
