import { embed, cosine } from "./embeddings.ts";
import type {
  Category,
  InboxItem,
  LearnedRule,
  TrainingExample,
  Workspace,
} from "./types.ts";

/** Skip a new example if it is near-identical to one we already have. */
const DEDUP_SIMILARITY = 0.95;
/** A rule needs at least this many consistent samples before it is trusted. */
const RULE_MIN_SAMPLES = 3;
/** …and this share of them must agree on the category. */
const RULE_MIN_SHARE = 0.8;
const INITIAL_QUALITY = 0.6;

/**
 * In-memory store for training examples and learned rules.
 *
 * In production this is a database (e.g. Postgres + pgvector for the embedding
 * column). The interface is deliberately small so swapping the backend is easy.
 */
export class TrainingStore {
  examples: TrainingExample[] = [];
  rules: LearnedRule[] = [];
  private seq = 0;

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}_${this.seq}`;
  }

  /** All examples in a workspace (the retrieval pool). */
  forWorkspace(workspace: Workspace): TrainingExample[] {
    return this.examples.filter((e) => e.workspace === workspace);
  }

  /**
   * Add a training example, unless a near-identical one already exists
   * (cosine > 0.95, same category). Returns the stored example, or the
   * existing duplicate.
   */
  addExample(input: {
    workspace: Workspace;
    inputText: string;
    expectedCategory: Category;
    sender?: string;
  }): TrainingExample {
    const embedding = embed(input.inputText);
    for (const e of this.forWorkspace(input.workspace)) {
      if (
        e.expectedCategory === input.expectedCategory &&
        cosine(embedding, e.embedding) > DEDUP_SIMILARITY
      ) {
        return e; // duplicate — don't grow the pool with noise
      }
    }
    const example: TrainingExample = {
      id: this.nextId("ex"),
      workspace: input.workspace,
      inputText: input.inputText,
      embedding,
      expectedCategory: input.expectedCategory,
      qualityScore: INITIAL_QUALITY,
      timesUsed: 0,
      sender: input.sender,
    };
    this.examples.push(example);
    return example;
  }

  markUsed(ids: string[]): void {
    for (const e of this.examples) if (ids.includes(e.id)) e.timesUsed += 1;
  }

  /** Reward (accepted) or penalize (corrected) the examples that were used. */
  adjustQuality(ids: string[], delta: number): void {
    for (const e of this.examples) {
      if (ids.includes(e.id)) {
        e.qualityScore = Math.max(0, Math.min(1, e.qualityScore + delta));
      }
    }
  }

  /** A confident deterministic rule for this item's sender, if one exists. */
  matchRule(item: InboxItem): LearnedRule | undefined {
    if (!item.sender) return undefined;
    return this.rules.find(
      (r) => r.workspace === item.workspace && r.sender === item.sender,
    );
  }

  /**
   * Pattern detection: if a sender's reviewed examples consistently resolve to
   * one category, promote that to a deterministic rule (mechanism 2). Returns
   * the rule if one was created or updated.
   */
  detectRule(workspace: Workspace, sender?: string): LearnedRule | undefined {
    if (!sender) return undefined;
    const samples = this.forWorkspace(workspace).filter((e) => e.sender === sender);
    if (samples.length < RULE_MIN_SAMPLES) return undefined;

    const counts = new Map<Category, number>();
    for (const s of samples) {
      counts.set(s.expectedCategory, (counts.get(s.expectedCategory) ?? 0) + 1);
    }
    let top: Category = "Other";
    let topCount = 0;
    for (const [cat, n] of counts) if (n > topCount) ((top = cat), (topCount = n));

    const share = topCount / samples.length;
    if (share < RULE_MIN_SHARE) return undefined;

    const existing = this.rules.find(
      (r) => r.workspace === workspace && r.sender === sender,
    );
    if (existing) {
      existing.category = top;
      existing.confidence = share;
      return existing;
    }
    const rule: LearnedRule = {
      id: this.nextId("rule"),
      workspace,
      sender,
      category: top,
      confidence: share,
      timesApplied: 0,
    };
    this.rules.push(rule);
    return rule;
  }
}
