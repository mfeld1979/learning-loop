/** Shared types for the learning loop. */

export type Workspace = "private" | "business" | "shared";

/** The classification target. Keep this small and meaningful. */
export type Category = "Task" | "Idea" | "Meeting" | "Content" | "Other";

/** What the human did with a suggestion. This is the fuel of the loop. */
export type Decision = "accepted" | "corrected" | "rejected";

/** How a suggestion was produced (for transparency + metrics). */
export type Via = "rule" | "few-shot" | "prior";

/** An immutable captured item awaiting classification. */
export interface InboxItem {
  id: string;
  workspace: Workspace;
  /** e.g. an email domain or channel — used for deterministic rule learning. */
  sender?: string;
  text: string;
}

/** The model's proposal for one item. */
export interface Suggestion {
  category: Category;
  confidence: number; // 0..1
  via: Via;
  /** IDs of the training examples that informed this suggestion (for feedback). */
  usedExampleIds: string[];
  ruleId?: string;
}

/** The human's review of a suggestion. */
export interface ReviewAction {
  decision: Decision;
  finalCategory: Category;
  note?: string;
}

/** A learned example, derived from review actions. Retrieved as a few-shot. */
export interface TrainingExample {
  id: string;
  workspace: Workspace;
  inputText: string;
  embedding: number[];
  expectedCategory: Category;
  /** Rises when this example leads to accepted suggestions, falls when corrected. */
  qualityScore: number;
  timesUsed: number;
  sender?: string;
}

/** A deterministic rule detected from repeated, consistent corrections. */
export interface LearnedRule {
  id: string;
  workspace: Workspace;
  sender: string;
  category: Category;
  confidence: number;
  timesApplied: number;
}
