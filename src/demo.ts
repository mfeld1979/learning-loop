import { TrainingStore } from "./store.ts";
import { classify } from "./classify.ts";
import { applyReview } from "./review.ts";
import type { Category, InboxItem } from "./types.ts";

const line = "─".repeat(68);

/** Tiny deterministic PRNG so the demo output is stable across runs. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(42);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;

const TEMPLATES: Record<Category, readonly ((t: string) => string)[]> = {
  Task: [
    (t) => `Task: send ${t} before the deadline`,
    (t) => `Action item — finish ${t} by the deadline`,
    (t) => `Task reminder: ${t} is due, deadline today`,
  ],
  Idea: [
    (t) => `Idea: what if we built ${t}`,
    (t) => `Idea — a concept for ${t}`,
    (t) => `New idea to explore: ${t} concept`,
  ],
  Meeting: [
    (t) => `Meeting notes: discussed ${t}, agenda set`,
    (t) => `Meeting agenda for ${t} with the team`,
    (t) => `Meeting recap on ${t}, blockers noted`,
  ],
  Content: [
    (t) => `Blog post about ${t}, ready to publish`,
    (t) => `Newsletter post on ${t} to publish`,
    (t) => `Social post about ${t}, publish soon`,
  ],
  Other: [
    (t) => `Note about ${t}`,
    (t) => `Misc note: ${t}`,
    (t) => `Random note on ${t}`,
  ],
};
const TOPICS: Record<Category, readonly string[]> = {
  Task: ["the invoice", "the report", "the slides", "the contract"],
  Idea: ["a referral program", "an onboarding flow", "a podcast series"],
  Meeting: ["the roadmap", "Q3 planning", "the partnership", "the retro"],
  Content: ["AI adoption", "brand voice", "remote work", "customer stories"],
  Other: ["lunch", "parking", "the wifi password", "office plants"],
};
const CATEGORIES = Object.keys(TEMPLATES) as Category[];

// A recurring sender whose messages are textually varied (so the model can't
// rely on the words) but ALWAYS belong to the same category. This is exactly
// where a deterministic, sender-based rule earns its keep — the signal is the
// sender, not the text.
const RULE_SENDER = "billing@vendor.example";
const SENDER_TEMPLATES: readonly ((id: string) => string)[] = [
  (id) => `Invoice ${id} attached, please review`,
  (id) => `Statement ${id} enclosed, your records`,
  (id) => `Payment summary ${id}, see the breakdown`,
];

interface StreamItem { item: InboxItem; truth: Category; }

function buildStream(n: number): StreamItem[] {
  const out: StreamItem[] = [];
  for (let i = 0; i < n; i++) {
    const fromSource = i % 6 === 2;
    let truth: Category;
    let text: string;
    let sender: string | undefined;
    if (fromSource) {
      truth = "Task"; // the user always files this sender's messages as a Task
      text = pick(SENDER_TEMPLATES)(`#${1000 + i}`);
      sender = RULE_SENDER;
    } else {
      truth = pick(CATEGORIES);
      text = pick(TEMPLATES[truth])(pick(TOPICS[truth]));
    }
    out.push({ item: { id: `item_${i + 1}`, workspace: "business", text, sender }, truth });
  }
  return out;
}

const pct = (x: number) => `${(x * 100).toFixed(0)}%`.padStart(4);

console.log(line);
console.log("LEARNING LOOP — simulated review stream (workspace: business)");
console.log("A simulated reviewer accepts correct guesses and corrects wrong ones.");
console.log(line);

const store = new TrainingStore();
const stream = buildStream(48);
const WINDOW = 12;
const correctness: boolean[] = [];
const confidences: number[] = [];
let viaRule = 0;

stream.forEach(({ item, truth }, i) => {
  const suggestion = classify(store, item);
  if (suggestion.via === "rule") viaRule++;

  const correct = suggestion.category === truth;
  correctness.push(correct);
  confidences.push(suggestion.confidence);

  // Simulated human review: accept if right, correct to the truth if wrong.
  const rulesBefore = store.rules.length;
  const result = applyReview(store, item, suggestion, {
    decision: correct ? "accepted" : "corrected",
    finalCategory: truth,
  });

  if (store.rules.length > rulesBefore && result.ruleLearned) {
    console.log(
      `  📐 item ${String(i + 1).padStart(2)}: learned rule  "${result.ruleLearned.sender}" → ${result.ruleLearned.category}  (conf ${pct(result.ruleLearned.confidence)}) — future items skip the model`,
    );
  }

  if ((i + 1) % WINDOW === 0) {
    const w = correctness.slice(-WINDOW);
    const c = confidences.slice(-WINDOW);
    const acc = w.filter(Boolean).length / w.length;
    const conf = c.reduce((s, x) => s + x, 0) / c.length;
    console.log(
      `  items ${String(i - WINDOW + 2).padStart(2)}–${String(i + 1).padStart(2)}:  accuracy ${pct(acc)}   avg confidence ${pct(conf)}   pool ${store.examples.length}`,
    );
  }
});

console.log(line);
const first = correctness.slice(0, WINDOW).filter(Boolean).length / WINDOW;
const last = correctness.slice(-WINDOW).filter(Boolean).length / WINDOW;
console.log(`Accuracy: first ${WINDOW} items ${pct(first)}  →  last ${WINDOW} items ${pct(last)}`);
console.log(`Training examples learned: ${store.examples.length}   ·   rules: ${store.rules.length}   ·   answered by rule (no model call): ${viaRule}`);
console.log("The system learned this user's style from corrections alone — no fine-tuning. ✦");
