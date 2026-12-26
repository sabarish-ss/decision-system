# The Full Council Debate: Building `decision-systems` (`gemini-decision-1`)

> **Format:** Complete back-and-forth engineering & product debate transcript, followed by the final unanimous specification.  
> **Cast:** Penny, Sheldon Cooper, Howard Wolowitz, Raj Koothrappali, Meredith Grey, Cristina Yang, Jackie Chan, Rajinikanth.  
> **Subject:** `sabarish-ss/decision-system` — live Vercel app calling `POST https://generativelanguage.googleapis.com/v1beta/decisions` (`gemini-decision-1`, `0` output tokens).  
> **Verified Benchmark Anchor:** BBC News 5-Class (`2,225` articles) — Logistic Regression `98.0%` (`0.76s`, `$0`), Random Forest `98.0%`, XGBoost `98.0%`, `gemini-decision-1` Zero-Shot `94.0%` (`29.13s`, `29,505` tokens for 50 test articles), Hybrid `LR (< 0.60) → Decision-1` `98.0%` (`9.73s`, `5,737` tokens, **`-80.6%` tokens**).

---

## Act I — First Impressions: The 45-Second Interviewer Test

**Penny:**
Okay, everyone sit down. Put the laptops away for ten seconds.
Sabarish asked us one simple thing: when an AI Architect or hiring manager clicks on `decision-systems-sabarish-ss-projects.vercel.app`, they should be *impressed* and want to hire him.
I just opened the current page. Honestly? It looks better now that he killed the sparkle icon and the rainbow pills, sure—but it still feels like a quiet room where nobody is telling me what to click first.

**Sheldon Cooper:**
Penny, the room is *supposed* to be quiet. This is not a Vegas slot machine; it is an instrument for calibrated probabilistic inference!
Unlike a chat model that generates prose token by token, hallucinates JSON syntax, and invents an uncalibrated "confidence: 9/10," `gemini-decision-1` returns zero output tokens. It maps one input directly onto probability distributions over `noul`, `choice`, and `score` primitives.

**Penny:**
Sheldon, you literally just lost the recruiter at the word *uncalibrated*.
Listen to me. She has 45 seconds before her next Zoom call. If she doesn't immediately see:
1. What this thing does,
2. That it's connected to a *real* live endpoint, and
3. One button she can click to see it work—
she closes the tab.

**Cristina Yang:**
Penny is right about the first ten seconds, even if she says it like she's pitching a perfume commercial.
When I walk into a trauma bay, I don't read a philosophy essay on the clipboard. I check vitals: pulse, BP, O2 sat.
Right now this app doesn't have vitals. Where is the **`GET /api/health`** endpoint proving that `https://generativelanguage.googleapis.com/v1beta/decisions` is reachable, that the model is `gemini-decision-1`, and whether the server has a key?

**Meredith Grey:**
And beyond vitals—why does any of this matter?
In the hospital, triage exists because you can't treat every bruise like a gunshot wound, and you can't send a gunshot wound home with a Band-Aid.
That's what Sabarish's confidence gate is! An `AUTO_DECIDE` at `0.94` saves human time. A `HUMAN_REVIEW` at `0.58` prevents a catastrophic mistake.
The UI should make that *tension* visible immediately.

**Howard Wolowitz:**
Oh, I know how to make it impressive! When the user hits Run, we dim the whole screen, play a subtle hydraulic hiss, zoom in on a 3D hologram of a neural router splitting into three glowing beams—

**Raj Koothrappali:**
Howard, stop. We literally just agreed on `deslop-ui`. No glowing beams, no 3D holograms, no pulsing status dots that pulse even when nothing is happening.
What actually impresses a senior AI architect is *clarity under pressure*—information density that looks effortless.

**Jackie Chan:**
Think of it like choreography. In a bad action movie, the camera shakes and cuts twenty times to hide the fact that nobody knows how to fight.
In a good scene, one wide shot, clean lighting, every movement has a reason.
On this website, every border, every line, every animation must have a physical reason to exist. If it's just decoration, cut it!

**Rajinikanth:**
Exactly. Style without substance is noise. Substance with effortless timing—that is presence.
Let's stop talking in circles and debate every single layer:
- First: what views should exist?
- Second: how does one question actually traverse the system?
- Third: what must the backend guarantee?
- Fourth: how fast and how expensive is every step?
- Fifth: how should it look and move?
- Sixth: how do we survive an AI Architect grilling in an interview?

**Sheldon Cooper:**
I accept this agenda. Although, for the record, I would have ordered backend before views, since epistemology precedes aesthetics.

**Cristina Yang:**
Nobody cares, Sheldon. Start with the views so we know what the user actually touches.

---

## Act II — Debating Every View and Screen

**Penny:**
Okay, how many tabs or pages do we actually need? Please don't say ten.

**Sheldon Cooper:**
Three primary views plus one header status popover. Anything more violates Occam's Razor:
1. **`Workbench`** — live single-pass inference and gate tuning.
2. **`Flow`** — step-by-step visual traversal of how one input becomes a routed decision.
3. **`Benchmark`** — verified empirical proof from `benchmark_xgb_rf_lr_vs_decision1.ipynb`.
4. **`Health` popover** — live output of `GET /api/health`.

**Raj Koothrappali:**
Hold on. Should those three views be separate Next.js routes (`/`, `/flow`, `/benchmark`) or client-side tabs inside `/`?

**Howard Wolowitz:**
Separate routes are cool for shareable URLs, like sending a recruiter straight to `/benchmark`.

**Cristina Yang:**
No, separate routes force full layout remounts and split React state. Keep them as tabs on `/` synced to URL hash (`#workbench`, `#flow`, `#benchmark`)—actually, or clean state—so when you run a live ticket on `Workbench` and click `Flow`, the *exact same* decision trace flows smoothly into the diagram!

**Meredith Grey:**
That's so much smarter. Imagine running a real "Production outage" ticket in `Workbench`, seeing `HUMAN_REVIEW`, clicking `Flow`, and watching *that specific ticket* light up the escalation path it actually took.

**Penny:**
Okay, I love that. Now tell me what's on the **`Workbench`** screen, pixel by pixel.

**Sheldon Cooper:**
A disciplined 12-column split grid on desktop (`max-w-6xl`), collapsing cleanly to one column on mobile:
- **Left rail (5 columns):**
  - Workflow selector dropdown (all 6 real repo presets: `Support Ticket Orchestrator`, `Community Content Moderation`, `Research Paper Screening`, `AI Assistant Router`, `Expense Receipt Approval`, `Product Review Insight Mining`).
  - One-line plain-English description of what the workflow does.
  - Input textarea with sample links right above it so a visitor can test an easy case, an urgent case, and an ambiguous edge case with one click.
  - `Ctrl / Cmd + Enter` hint beside the single primary button (`Run decision`).
  - Below a single hairline divider: two precision sliders — `Confidence gate` (`0.40–0.95`) and `Margin gate` (`0.00–0.60`).

**Cristina Yang:**
And on the **Right rail (7 columns):**
- Empty state that is brutally honest: *"No mock results. Add a Gemini API key and run a decision to inspect live probabilities from `v1beta/decisions`."*
- Once a response arrives from `POST /api/decide`:
  - Top summary row: Verdict (`AUTO DECIDE`, `FLAG MARGIN`, or `HUMAN REVIEW`), one-line human-readable reason, and monospace `tabular-nums` telemetry: `latencyMs · inputTokens · 0 out`.
  - Clean hairline-separated list (no nested card soup!) of every batched question returned in that single call.
  - Collapsible `Raw API payload & response` drawer showing the exact URL, exact request JSON, and exact raw response JSON from Google.
  - Compact `Recent runs` table comparing workflow, outcome, token count, and latency across the session.

**Penny:**
Wait—what happens when someone clicks **Set API key** in the header?

**Raj Koothrappali:**
We already fixed that! It opens a single clean inline bar right below the header that:
1. Names **`gemini-decision-1`** explicitly.
2. Links straight to **`https://aistudio.google.com/apikey`** (*"Get key at Google AI Studio ↗"*).
3. Accepts the key into `sessionStorage` only (never persisted to disk, never logged server-side).

**Howard Wolowitz:**
What if Sabarish *does* add `GEMINI_API_KEY` to Vercel environment variables for a demo day?

**Cristina Yang:**
Then `GET /api/health` returns `serverKeyConfigured: true`, the header shows `"Server key ready"` in muted emerald, and visitors can click `Run decision` immediately with zero key entry—while still hitting the *real* Google endpoint.

**Meredith Grey:**
Okay, what about the **`Flow`** view? How do we keep it from turning into one of those ugly spaghetti diagrams nobody reads?

**Jackie Chan:**
Keep it strictly left-to-right (or top-to-bottom on mobile) in **five crisp nodes**:
1. **Input** (`text`, word/char count, estimated tokens).
2. **Fast-Path Check** (conceptual classical ML tier: `LR / TF-IDF`, `~1ms`, `$0` — shown as active/bypassed depending on mode).
3. **`gemini-decision-1` Batch Call** (shows `N` questions packed into `1` HTTP request, `0` output tokens).
4. **Gate Evaluation** (`minConfidence >= threshold` AND `minMargin >= threshold`).
5. **Outcome** (`AUTO_DECIDE` vs. `FLAG_MARGIN` vs. `HUMAN_REVIEW`).

**Sheldon Cooper:**
Crucial detail! Node 3 must visibly show that all questions (`team`, `urgent`, `refund_requested`, `mood`) are evaluated in **parallel over the same single input** inside one `POST /v1beta/decisions` call—not four sequential LLM calls!

**Rajinikanth:**
That alone saves the interview. Ninety percent of candidates call an LLM four times in a loop and wonder why latency is 4.8 seconds. Showing `1 call -> 4 calibrated answers` makes the architecture click instantly.

**Penny:**
Now tell me about the **`Benchmark`** view. Please make it understandable even if I've never trained a Random Forest.

**Sheldon Cooper:**
We present Sabarish's *exact* BBC News 5-class benchmark (`2,225` articles, `1,780` train, `50` held-out test evaluations):
- **Logistic Regression (TF-IDF):** `98.0%` accuracy · `0.76s` · `0` tokens · `$0` API cost.
- **Random Forest (TF-IDF):** `98.0%` accuracy · trained locally · `0` tokens.
- **XGBoost (TF-IDF):** `98.0%` accuracy · trained locally · `0` tokens.
- **`gemini-decision-1` (Zero-Shot):** `94.0%` accuracy · `29.13s` · `29,505` tokens (no training data needed!).
- **Hybrid (`LR < 0.60 → Decision-1`):** `98.0%` accuracy · `9.73s` · `5,737` tokens (**`-80.6%` tokens**).

**Howard Wolowitz:**
And add one interactive **Monthly Volume Slider** (`1,000` to `1,000,000` items/month)!
As you drag it, it computes live:
- Pure `gemini-decision-1` token footprint (~`590` tokens/item based on `29,505 / 50`).
- Hybrid token footprint (~`115` tokens/item based on `5,737 / 50`).
- Tokens saved every month (`80.6%` reduction).
- Estimated latency saved (`3x` faster wall-clock time).

**Cristina Yang:**
Clearly label that calculator as **projected from the 50-article repo benchmark**, not a live billing quote. An AI Architect will spot a fake claim in two seconds, and respect an explicitly scoped projection immediately.

---

## Act III — Deep Dive on Backend, API Contracts & Reliability

**Sheldon Cooper:**
Let us inspect the backend with surgical skepticism. First: `POST /api/decide`. What can go wrong in production?

**Cristina Yang:**
Everything:
1. Missing API key → must return `HTTP 401` with `{ code: "MISSING_API_KEY" }`, never a mock response.
2. Empty input or >16,000 characters → must return `HTTP 400`.
3. Invalid question schema → remember the exact real bug in `logs/support_tickets.jsonl`:
   `HTTP 400: The value is invalid for 'questions.has_request.criteria'. Expected an object, got string.`
   Our `buildApiQuestions()` strictly wraps `noul` rules as `{ true_description, false_description }`.
4. Upstream Google timeout → `AbortSignal.timeout(45_000)`.
5. Transient `429` or `5xx` → return exact upstream status and message wrapped cleanly as `HTTP 502` so the UI tells the truth.
6. Unknown response field renaming in `v1beta` → `parseGeminiDecisionResponse()` mirrors `decision_kit/answers.py` (`RESULT_KEYS`, `NAME_KEYS`, `PROB_KEYS`, `PROBS_KEYS`, `CHOICE_KEYS`, `SCORE_KEYS`, `USAGE_KEYS`, `TOKEN_KEYS`).

**Raj Koothrappali:**
Now let's design **`GET /api/health`** carefully! What should it return and how should it work?

**Howard Wolowitz:**
Just check `Boolean(process.env.GEMINI_API_KEY)` and return `{ ok: true }`?

**Sheldon Cooper:**
No! That only tells you your Next.js container hasn't crashed. The user explicitly asked for an endpoint that shows **`gemini-decision-1` endpoint reachability and active status**.

**Cristina Yang:**
Do a lightweight probe against `https://generativelanguage.googleapis.com/v1beta/decisions` using `fetch` with a `3,500ms` timeout (e.g., `HEAD` or an unauthenticated `POST` check to measure TCP/TLS/API edge response without spending a single token).
- Note carefully: Google's edge returning `400`, `401`, `403`, or `405` on an empty probe **still proves the endpoint is live and reachable**! Only network errors, DNS failures, or timeouts mean `reachable: false`.
- Measure `pingMs` with `performance.now()`.
- Return:
  ```json
  {
    "status": "active",
    "model": "gemini-decision-1",
    "endpoint": "https://generativelanguage.googleapis.com/v1beta/decisions",
    "reachable": true,
    "upstreamStatus": 401,
    "pingMs": 118,
    "serverKeyConfigured": false,
    "outputTokens": 0,
    "checkedAt": "2026-12-27T01:25:00.000Z"
  }
  ```

**Meredith Grey:**
That's honest engineering. Zero wasted tokens, zero fake "200 OK" lies, and real proof of live connectivity.

**Jackie Chan:**
And when the user wants to verify *their* specific key works? That happens naturally on their first `POST /api/decide` call—if Google accepts the key, we show the real raw JSON response and token count; if Google rejects it, we show the exact error message.

**Rajinikanth:**
One check for reachability. One real call for inference. Clean boundary.

---

## Act IV — Visual System, Motion & Anti-Slop Discipline

**Penny:**
Okay, Jackie—you're the motion director here. Give me the exact animation spec so the site feels *buttery smooth* without making my laptop fan spin up.

**Jackie Chan:**
Five rules. No exceptions:
1. **Only animate GPU-composited properties:** `transform` (`translateY`, `scaleX`), `opacity`. Never animate `width`, `height`, `top`, `left`, or `filter: blur()`.
2. **Probability bars use `scaleX`:** Instead of `style={{ width: pct(p) }}`, use `style={{ transform: \`scaleX(${p})\`, transformOrigin: "left" }}`. Smooth 60fps even when dragging sliders continuously at 120Hz!
3. **One easing curve across the entire app:** `cubic-bezier(0.22, 1, 0.36, 1)` (fast crisp exit, calm damped settle).
   - Micro hover/focus: `120ms`.
   - Probability bar & threshold tick: `220ms`.
   - Tab switch / panel reveal: `180ms` fade + `6px` vertical settle.
4. **Zero-millisecond slider feedback:** Dragging `Confidence gate` or `Margin gate` recalculates `evaluateGate()` locally in React `useMemo`, moving the hairline threshold marker across every bar in real time with *zero* API calls.
5. **Accessibility first:** Wrap all transitions in `@media (prefers-reduced-motion: reduce)` so users who disable motion get instant crisp swaps.

**Meredith Grey:**
And let's double-check our `deslop-ui` audit checklist from `kmaida/deslop-skills`:
- Sparkles icon or decorative logo icon? **Removed.**
- All-caps microtext headers (`USE CASES`, `CONFIDENCE GATES`)? **Removed.**
- Announcement/metadata pill badges cluttering the header? **Removed.**
- Nested bordered cards inside bordered cards? **Removed — hairline rows only.**
- Neon green splashed everywhere? **Removed — monochrome `#0a0a0b` / `#111113` / `#232327` / `#ededef`, signal color *only* on gate verdicts and endpoint status.**
- Monospace `tabular-nums` on every probability, margin, token, and millisecond? **Required.**

**Howard Wolowitz:**
Wait—can we keep *one* subtle status dot next to `gemini-decision-1` in the header when `GET /api/health` confirms `reachable: true`?

**Raj Koothrappali:**
Yes! Remember `deslop-ui`'s core rule: *"The slop is never the element. It is the reflexive, meaningless use of the element."*
A tiny `6px` static dot (no infinite pulsing animation!) that literally maps to `GET /api/health` (`#34d399` reachable, `#fbbf24` key missing, `#f87171` unreachable) **earns its place** because it conveys real live state.

**Penny:**
I actually like that. It looks like Vercel or Linear—quiet, sharp, expensive.

---

## Act V — How One Question Traverses the System (End-to-End Trace)

**Sheldon Cooper:**
Let us trace one real ticket verbatim so there is zero ambiguity.

> **Input (`T1`):** *"Hi, I was charged twice on my Visa card for invoice #4821 yesterday. Please issue a refund for the duplicate charge right away. I am annoyed this happened twice this year."*

**Step 1 — Client Validation (`< 1ms`):**
- Checks non-empty input, length `<= 16,000`, API key present (either server env or `sessionStorage`).
- Packs `4` batched questions (`team`, `urgent`, `refund_requested`, `mood`) into one JSON payload.

**Step 2 — Transport (`POST /api/decide`):**
- Server forwards `model: "gemini-decision-1"` + `input` + structured `questions` (`noul`, `choice`, `score`) to `https://generativelanguage.googleapis.com/v1beta/decisions`.
- Sets `x-goog-api-key` from request header or `process.env.GEMINI_API_KEY`.
- Enforces `45s` abort timeout.

**Step 3 — Single-Pass Model Inference (`~400–900ms`, `0` output tokens):**
- `gemini-decision-1` evaluates all 4 questions simultaneously against the shared input representation.
- No autoregressive text decoding.
- No JSON parsing failures.
- Returns calibrated probabilities + `usage` token metadata.

**Step 4 — Contract Normalization (`< 1ms`):**
- `parseGeminiDecisionResponse()` maps Google's raw JSON into strict typed objects:
  - `team` (`choice`): `value`, `confidence`, `probabilities`, `runnerUp`, `margin`.
  - `urgent` (`noul`): `value`, `probability`, `confidence`.
  - `refund_requested` (`noul`): `value`, `probability`, `confidence`.
  - `mood` (`score`): `value`, `level`, `label`, `top`, `share`, `probabilities`.

**Step 5 — Deterministic Confidence & Margin Gate (`< 1ms`, re-runnable client-side at `0ms`):**
- Computes `minConfidenceSeen` across all `yes_no` and `pick_one` answers.
- Computes `minMarginSeen` across all `pick_one` answers (`#1 probability - #2 probability`).
- Evaluates:
  - If `minConfidenceSeen < minConfidence` → `HUMAN_REVIEW`.
  - Else if `minMarginSeen < minMargin` → `FLAG_MARGIN`.
  - Else → `AUTO_DECIDE`.

**Step 6 — Audit & Proof (`< 1ms`):**
- Appends immutable entry to session audit log (`id`, `timestamp`, `flowId`, `model`, `latencyMs`, `tokens`, `outputTokens: 0`, `outcome`, `minConfidenceSeen`, `minMarginSeen`).
- Exposes exact `requestPayload` and `rawResponse` in the collapsible **Raw API Proof** drawer.

**Cristina Yang:**
Notice that Steps 1, 4, 5, and 6 combined take less than **4 milliseconds** of deterministic code. All intelligence sits cleanly behind one isolated HTTP boundary (`Step 3`).

---

## Act VI — Mock AI Architect Interview Grilling

**Rajinikanth (acting as Principal AI Architect):**
Okay, Sabarish, you're in my final round. Hit me.
*Question 1: Why build on `gemini-decision-1` instead of prompting `gemini-2.5-flash` with structured JSON output?*

**Sheldon Cooper:**
Because structured JSON mode still forces an autoregressive decoder to emit tokens one by one, risking truncation, schema drift, and latency variance—and any "confidence" number inside the JSON is self-reported text, not a calibrated probability distribution. `gemini-decision-1` gives `0` output tokens, guaranteed structure, and calibrated probabilities (`0.01–0.99`) you can threshold mathematically.

**Rajinikanth:**
*Question 2: You put a `0.85` confidence gate in production. How do you know it's not too expensive?*

**Howard Wolowitz:**
Because we benchmarked it on `2,225` BBC News articles! Pure `gemini-decision-1` hit `94.0%` zero-shot using `29,505` tokens (`29.13s`). Putting a free, `0.76s` TF-IDF Logistic Regression model in front and only escalating uncertain samples (`< 0.60` confidence) to `gemini-decision-1` hit **`98.0%` accuracy** in `9.73s` with **`5,737` tokens**—an **`80.6%` token reduction** and **`3x` speedup**.

**Rajinikanth:**
*Question 3: What if Google's `v1beta/decisions` API renames a field tomorrow morning?*

**Cristina Yang:**
Only **one** file in the codebase reads raw API JSON: `parseGeminiDecisionResponse()` in `src/lib/scoring-engine.ts` (mirroring `decision_kit/answers.py`). All keys live in explicit lookup tuples (`RESULT_KEYS`, `PROB_KEYS`, `PROBS_KEYS`, `CHOICE_KEYS`, `SCORE_KEYS`). Zero blast radius across the UI or routing logic.

**Rajinikanth:**
*Question 4: How do I know your Vercel demo isn't just hardcoding fake probabilities?*

**Meredith Grey:**
Three ways:
1. There is **no heuristic or mock fallback** anywhere in production code. Without a `GEMINI_API_KEY`, `POST /api/decide` returns `HTTP 401`.
2. `GET /api/health` independently probes `https://generativelanguage.googleapis.com/v1beta/decisions` and reports real ping latency and reachability.
3. Every result includes a collapsible **Raw API payload & response** drawer showing the exact request and exact JSON returned from Google.

**Rajinikanth:**
*Question 5: What would you build next at scale?*

**Jackie Chan:**
Offline calibration monitoring (Brier score & reliability curves on the JSONL audit log), shadow-mode A/B testing between classical ML and `gemini-decision-1`, and automatic retraining of the fast-path Logistic Regression model using high-confidence `gemini-decision-1` labels (already prototyped in `Use case 7 - Self-Training Classifier.ipynb`).

**Penny:**
You're hired. Seriously—if you say those five answers while clicking through that clean monochrome app, I'd give you the offer before lunch.

---

## Final Unanimous Specification (Ship Checklist)

| # | Component | Exact Contract | Status |
|---|---|---|---|
| 1 | `POST /api/decide` | Live `gemini-decision-1` inference only (`v1beta/decisions`, `noul` object criteria fix, `0` output tokens, `401` if no key) | Shipped (`272e839`) |
| 2 | Deslopped UI | Minimal monochrome split workbench (`#0a0a0b` / `#111113` / `#232327`), hairline rows, `tabular-nums`, `Ctrl+Enter` | Shipped (`443d1fb`) |
| 3 | API Key Flow | Inline drawer naming `gemini-decision-1` + direct link to `https://aistudio.google.com/apikey` (`sessionStorage` only) | Shipped (`b697fae`) |
| 4 | README Link | Live Vercel URL right under title in `README.md` | Shipped (`7ae11c5`) |
| 5 | `GET /api/health` | Live reachability probe to `v1beta/decisions`, `pingMs`, `serverKeyConfigured`, `model`, `outputTokens: 0` | Ready to build |
| 6 | Instant Gate Re-Eval | Client-side `useMemo` re-evaluation when sliders move (`0ms`, `0` tokens spent) | Ready to build |
| 7 | `Flow` Tab | 5-node traversal trace showing `Input -> Fast Path -> 1 Batched Call -> Gate -> Outcome` for the active run | Ready to build |
| 8 | `Benchmark` Tab | Verified BBC News 5-class table + interactive monthly volume token-savings calculator (`-80.6%` projected) | Ready to build |
| 9 | Smooth GPU Motion | `scaleX` probability bars, `cubic-bezier(0.22, 1, 0.36, 1)` easing, `prefers-reduced-motion` support | Ready to build |

---

*Signed unanimously by the Council.*
