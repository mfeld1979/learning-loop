import { test } from "node:test";
import assert from "node:assert/strict";

import { TrainingStore } from "../src/store.ts";
import { classify } from "../src/classify.ts";
import { applyReview } from "../src/review.ts";
import type { InboxItem } from "../src/types.ts";

const item = (text: string, extra: Partial<InboxItem> = {}): InboxItem => ({
  id: "x",
  workspace: "business",
  text,
  ...extra,
});

test("cold start: no examples → low-confidence prior", () => {
  const store = new TrainingStore();
  const s = classify(store, item("Task: send the invoice before the deadline"));
  assert.equal(s.via, "prior");
  assert.equal(s.category, "Other");
  assert.ok(s.confidence < 0.5);
});

test("learns from examples: similar item is classified via few-shot", () => {
  const store = new TrainingStore();
  store.addExample({ workspace: "business", inputText: "Task: send the invoice before the deadline", expectedCategory: "Task" });
  store.addExample({ workspace: "business", inputText: "Action item — finish the report by the deadline", expectedCategory: "Task" });

  const s = classify(store, item("Task reminder: the contract is due, deadline today"));
  assert.equal(s.category, "Task");
  assert.equal(s.via, "few-shot");
  assert.ok(s.confidence > 0.3);
});

test("a correction creates a training example", () => {
  const store = new TrainingStore();
  const it = item("Meeting agenda for Q3 planning with the team");
  const suggestion = classify(store, it); // prior → Other
  const res = applyReview(store, it, suggestion, { decision: "corrected", finalCategory: "Meeting" });
  assert.ok(res.createdExample);
  assert.equal(store.examples.length, 1);
  assert.equal(store.examples[0]!.expectedCategory, "Meeting");
});

test("a high-confidence acceptance does NOT grow the pool", () => {
  const store = new TrainingStore();
  const it = item("anything");
  const res = applyReview(
    store,
    it,
    { category: "Task", confidence: 0.95, via: "few-shot", usedExampleIds: [] },
    { decision: "accepted", finalCategory: "Task" },
  );
  assert.equal(res.createdExample, undefined);
  assert.equal(store.examples.length, 0);
});

test("near-duplicate examples are de-duplicated", () => {
  const store = new TrainingStore();
  store.addExample({ workspace: "business", inputText: "Meeting agenda for the roadmap", expectedCategory: "Meeting" });
  store.addExample({ workspace: "business", inputText: "Meeting agenda for the roadmap", expectedCategory: "Meeting" });
  assert.equal(store.examples.length, 1);
});

test("repeated consistent sender promotes a deterministic rule, then short-circuits", () => {
  const store = new TrainingStore();
  const sender = "weekly@acme.example";
  for (const t of ["AI adoption", "brand voice", "remote work"]) {
    const it = item(`Newsletter post on ${t} to publish`, { sender });
    const s = classify(store, it);
    applyReview(store, it, s, { decision: "corrected", finalCategory: "Content" });
  }
  assert.equal(store.rules.length, 1);

  const next = classify(store, item("Social post about customer stories, publish soon", { sender }));
  assert.equal(next.via, "rule");
  assert.equal(next.category, "Content");
});

test("workspaces are isolated", () => {
  const store = new TrainingStore();
  store.addExample({ workspace: "private", inputText: "Task: send the invoice before the deadline", expectedCategory: "Task" });
  const s = classify(store, item("Task reminder: the contract is due, deadline today", { workspace: "business" }));
  assert.equal(s.via, "prior"); // the private example must not leak into business
});
