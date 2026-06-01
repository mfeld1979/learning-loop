# Learning Loop

> A classifier that learns *your* style from *your* corrections — no fine-tuning, no runtime dependencies.

A small pattern (TypeScript, zero dependencies) for AI pipelines with a human in
the loop. The model proposes a classification; you accept or correct it; your
decisions become the training data that makes the next proposal better. After a
few dozen reviews the system reflects how *you* sort things — without ever
training a model.

```
The machine proposes.  The human decides.  The decisions teach the machine.
```

This is the generalized, anonymized core of a real personal inbox-triage system
(captured notes, mails, voice memos → categories, projects, people).

> **A note on authorship.** I'm not a software developer — I work in strategic
> communication and AI transformation. This repository is a *concept*: I designed
> the pattern and wrote it up; the code was implemented with AI assistance. The
> contribution is the idea, not the craftsmanship. See [Why this exists](#why-this-exists).
> Developers who'd refine it — pull requests welcome.

---

## The problem

Fine-tuning to teach a model your personal taxonomy is heavy: you need data, a
pipeline, and a retrain every time your taste shifts. But you're already
producing the perfect signal — every time you accept or fix a suggestion. The
trick is to *capture that signal and feed it back*, cheaply, immediately.

## The idea: three mechanisms

```
        ┌─────────────┐
        │ inbox item  │ (immutable)
        └──────┬──────┘
               ▼
   ┌───────────────────────────┐     1) RULE PRE-PASS (deterministic)
   │ classify                  │◀───    a confident sender/pattern rule
   │  1. learned rule?  ───────────▶    short-circuits — no model call
   │  2. else few-shot vote    │
   └──────┬────────────────────┘     2) FEW-SHOT (immediate learning)
          ▼                              retrieve similar past examples by
   ┌───────────────┐                     embedding, weighted by quality,
   │  suggestion   │ (category + conf)    and let them vote
   └──────┬────────┘
          ▼
   ┌───────────────┐                  human accepts / corrects
   │ human review  │
   └──────┬────────┘
          ▼
   ┌──────────────────────────────────────────────┐
   │ • quality feedback on the examples used        │
   │ • correction → new training example            │
   │ • repeated consistent pattern → learned rule    │
   └──────────────────────────────────────────────┘
          │
          └──────────► 3) PROMPT EVOLUTION (the long game — see Limitations)
```

| # | Mechanism | When it kicks in | File |
|---|---|---|---|
| 1 | **Few-shot injection** | immediately | [`fewshot.ts`](src/fewshot.ts), [`classify.ts`](src/classify.ts) |
| 2 | **Learned rules** (deterministic pre-pass) | after a sender/pattern is consistent | [`store.ts`](src/store.ts) |
| 3 | **Prompt evolution** | periodic reflection | documented, not in scope (see below) |

**The feedback that curates itself:** each example carries a `qualityScore`. It
rises when the example leads to an accepted suggestion and falls when it leads to
a correction — so good examples surface more often and bad ones fade. A
correction always becomes a new example; a low-confidence acceptance becomes one
too (as confirmation); near-duplicates are skipped.

## Quickstart

Requires **Node.js ≥ 22.6** (runs the TypeScript directly — no build step).

```bash
npm install      # only dev types; the library itself has zero dependencies
npm run demo     # watch accuracy and confidence climb over a simulated review stream
npm test         # the loop, proven
```

The demo streams 48 items past a *simulated reviewer* (it accepts correct guesses
and corrects wrong ones). Typical run:

```
items  1–12:  accuracy  50%   avg confidence  33%   pool 12
📐 item 21: learned rule  "billing@vendor.example" → Task  (conf 100%) — future items skip the model
items 13–24:  accuracy  92%   avg confidence  49%   pool 22
items 25–36:  accuracy 100%   avg confidence  74%   pool 29
items 37–48:  accuracy 100%   avg confidence  91%   pool 30
```

It starts near-random, learns from corrections, and partway through discovers a
deterministic rule — after which those items skip the model entirely.

## How it works

```ts
import { TrainingStore } from "./src/store.ts";
import { classify } from "./src/classify.ts";
import { applyReview } from "./src/review.ts";

const store = new TrainingStore();

const suggestion = classify(store, item);          // rule → or few-shot vote
// ...show suggestion to the user...
applyReview(store, item, suggestion, {             // capture their decision
  decision: "corrected",
  finalCategory: "Task",
});                                                // → store learns
```

## Wiring real providers

The demo is fully offline by mocking two things; both are single-function swaps:

- **Embeddings** — [`embeddings.ts`](src/embeddings.ts) uses a hashed bag-of-words.
  Replace `embed()` with a call to a real model (Voyage, OpenAI
  `text-embedding-3`, …). Nothing else changes.
- **The classifier** — `classify()` stands in for the LLM with a similarity vote.
  In production you'd send [`buildPrompt()`](src/classify.ts) (instructions +
  retrieved few-shots + the item) to Claude/GPT with structured output, and parse
  its category + confidence. The store, retrieval, feedback and rules are
  identical either way.

## Limitations (honest notes)

- **The mock embedding is a stand-in.** A hashed bag-of-words captures vocabulary
  overlap, not meaning. Real embeddings cluster paraphrases the mock would miss —
  swap them in for real use.
- **Rule detection is deliberately simple** (consistent sender → category). Real
  pattern detection can key on more (domain, time, length) and should always be
  confirmed by the user before it auto-applies.
- **Prompt evolution (mechanism 3) is out of scope here.** Periodically asking a
  model "given these corrections, how should the system prompt change?" is
  powerful but needs a real model and human approval of each new prompt version.
  It's documented as the long game, kept separate from the deterministic core.
- **Privacy is structural, not cryptographic:** workspaces (`private` /
  `business` / `shared`) are a hard retrieval boundary so private examples never
  inform business classification — but this isn't access control.
- Single-user model. Multi-tenant use would key the store per user.

## Why this exists

I'm not a software developer. For over 20 years I worked in radio and strategic
communication; today I advise on brand and AI transformation —
**Mensch · Marke · Maschine** (people, brands, and machines).

This pattern is that triad in miniature. The **machine** proposes, the **human**
decides, and — this is the point — the human's decisions are what teach the
machine. No black-box training run; just your judgement, captured and fed back.
It keeps the person in charge of what the system becomes.

I designed the pattern; AI helped me build it. If it's useful, take it, change
it, improve it. More on how I think: [margenfeld.com](https://margenfeld.com).

## License

[MIT](LICENSE) © 2026 Stefan Margenfeld
