import type { TrainingStore } from "./store.ts";
import type { InboxItem, LearnedRule, ReviewAction, Suggestion, TrainingExample } from "./types.ts";

/** Reward the examples that led to an accepted suggestion. */
const REWARD = 0.05;
/** Penalize the examples that misled a corrected suggestion. */
const PENALTY = 0.08;
const REJECT_PENALTY = 0.05;
/** Below this confidence, even an accepted suggestion becomes a training example. */
const CONFIRM_BELOW = 0.85;

export interface ReviewResult {
  decision: ReviewAction["decision"];
  createdExample?: TrainingExample;
  ruleLearned?: LearnedRule;
}

/**
 * Apply a human review — the heart of the loop.
 *
 *  1) Feedback: adjust the quality of the examples that informed the suggestion
 *     (reward on accept, penalize on correct/reject). This is how the few-shot
 *     pool self-curates without any training.
 *  2) Learn: turn the decision into a new training example when it's valuable —
 *     always on a correction, and on a low-confidence acceptance as confirmation.
 *  3) Generalize: re-check whether this sender now has a consistent pattern
 *     worth promoting to a deterministic rule.
 */
export function applyReview(
  store: TrainingStore,
  item: InboxItem,
  suggestion: Suggestion,
  action: ReviewAction,
): ReviewResult {
  const delta =
    action.decision === "accepted"
      ? REWARD
      : action.decision === "corrected"
        ? -PENALTY
        : -REJECT_PENALTY;
  store.adjustQuality(suggestion.usedExampleIds, delta);

  let createdExample: TrainingExample | undefined;
  const worthLearning =
    action.decision === "corrected" ||
    (action.decision === "accepted" && suggestion.confidence < CONFIRM_BELOW);
  if (worthLearning) {
    createdExample = store.addExample({
      workspace: item.workspace,
      inputText: item.text,
      expectedCategory: action.finalCategory,
      sender: item.sender,
    });
  }

  const ruleLearned = store.detectRule(item.workspace, item.sender);
  return { decision: action.decision, createdExample, ruleLearned };
}
