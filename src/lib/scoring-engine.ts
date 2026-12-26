import {
  ChoiceAnswer,
  DecisionAnswer,
  DecisionQuestion,
  DecisionRequest,
  GateStatus,
  ScoreAnswer,
  YesNoAnswer,
} from "./types";

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "is", "are", "was", "were", "be", "to", "of", "in",
  "for", "on", "with", "at", "by", "from", "this", "that", "it", "i", "we", "you",
  "my", "our", "your", "me", "us", "as", "if", "can", "will", "just", "have", "has",
]);

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9%₹#\s-]/g, " ").replace(/\s+/g, " ").trim();
}

function tokenize(text: string): string[] {
  return normalize(text)
    .split(" ")
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

function round(n: number, d = 3): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

function softmax(scores: Record<string, number>, temperature = 0.85): Record<string, number> {
  const entries = Object.entries(scores);
  if (entries.length === 0) return {};
  const maxVal = Math.max(...entries.map(([, v]) => v));
  const exps = entries.map(([k, v]) => [k, Math.exp((v - maxVal) / temperature)] as const);
  const sum = exps.reduce((acc, [, e]) => acc + e, 0) || 1;
  const result: Record<string, number> = {};
  for (const [k, e] of exps) {
    result[k] = round(e / sum, 4);
  }
  return result;
}

function matchHints(normalizedText: string, tokens: Set<string>, hints: string[]): string[] {
  const matched: string[] = [];
  for (const rawHint of hints) {
    const h = normalize(rawHint);
    if (!h) continue;
    if (h.includes(" ")) {
      if (normalizedText.includes(h)) matched.push(rawHint.trim());
    } else if (tokens.has(h) || normalizedText.includes(h)) {
      matched.push(rawHint.trim());
    }
  }
  return Array.from(new Set(matched));
}

function scoreYesNo(
  text: string,
  tokens: Set<string>,
  q: Extract<DecisionQuestion, { type: "yes_no" }>
): YesNoAnswer {
  const posHints = q.positiveHints?.length
    ? q.positiveHints
    : tokenize(q.prompt).slice(0, 10);
  const negHints = q.negativeHints ?? [];

  const posHits = matchHints(text, tokens, posHints);
  const negHits = matchHints(text, tokens, negHints);

  // Calibrated logit: base prior slightly negative (-0.6) so matches push up smoothly
  const logit = -0.6 + posHits.length * 1.15 - negHits.length * 0.9;
  const probability = round(Math.min(0.985, Math.max(0.015, sigmoid(logit))), 4);
  const value = probability >= 0.5;
  const confidence = round(value ? probability : 1 - probability, 4);

  return {
    type: "yes_no",
    value,
    probability,
    confidence,
    evidence: [...posHits.map((h) => `+${h}`), ...negHits.map((h) => `-${h}`)],
  };
}

function scorePickOne(
  text: string,
  tokens: Set<string>,
  q: Extract<DecisionQuestion, { type: "pick_one" }>
): ChoiceAnswer {
  const rawScores: Record<string, number> = {};
  const evidence: Record<string, string[]> = {};

  for (const [label, desc] of Object.entries(q.options)) {
    const hints = desc
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const labelHits = matchHints(text, tokens, [label.replace(/_/g, " ")]);
    const descHits = matchHints(text, tokens, hints);
    const uniqueHits = Array.from(new Set([...labelHits, ...descHits]));
    evidence[label] = uniqueHits;
    rawScores[label] = uniqueHits.length * 1.25 + (labelHits.length > 0 ? 0.35 : 0);
  }

  const probabilities = softmax(rawScores, 0.9);
  const sorted = Object.entries(probabilities).sort((a, b) => b[1] - a[1]);
  const [topLabel, topProb] = sorted[0] ?? ["unknown", 0];
  const [runnerUp, runnerProb] = sorted[1] ?? ["none", 0];
  const margin = round(Math.max(0, topProb - runnerProb), 4);

  return {
    type: "pick_one",
    value: topLabel,
    confidence: round(topProb, 4),
    probabilities,
    runnerUp,
    margin,
    evidence,
  };
}

const NEGATIVE_WORDS = new Set([
  "crash", "crashes", "bug", "error", "broken", "urgent", "twice", "annoyed", "upset",
  "furious", "angry", "stupid", "idiot", "worthless", "hate", "toxic", "abuse", "cancel",
  "canceling", "switching", "locked", "outage", "502", "missing", "forgot", "alcohol",
  "cocktails", "champagne", "fraud", "scam", "slow", "worst", "fail", "failed", "bad",
]);

const INTENSE_WORDS = new Set([
  "urgent", "furious", "idiot", "worthless", "outage", "immediately", "right away",
  "every time", "canceling", "guaranteed", "severe", "shut up", "emergency", "!",
]);

const POSITIVE_WORDS = new Set([
  "thanks", "thank", "love", "great", "amazing", "helpful", "saved", "fast",
  "clean", "attached", "invoice", "compliant", "calm", "recommend", "benchmark",
]);

function scoreRate(
  text: string,
  tokens: Set<string>,
  q: Extract<DecisionQuestion, { type: "rate" }>
): ScoreAnswer {
  const levels = q.levels.length >= 2 ? q.levels : ["low", "medium", "high"];
  const top = levels.length - 1;
  const promptLower = q.prompt.toLowerCase();
  const isPositiveScale = promptLower.includes("sentiment") || promptLower.includes("priority");

  let negCount = 0;
  let posCount = 0;
  let intenseCount = 0;
  const evidence: string[] = [];

  for (const w of tokens) {
    if (NEGATIVE_WORDS.has(w)) {
      negCount += 1;
      evidence.push(w);
    }
    if (POSITIVE_WORDS.has(w)) {
      posCount += 1;
      evidence.push(w);
    }
    if (INTENSE_WORDS.has(w)) {
      intenseCount += 1;
    }
  }
  const exclamations = (text.match(/!/g) || []).length;
  intenseCount += Math.min(2, exclamations);

  // Target center index (0..top)
  let target = isPositiveScale
    ? top * 0.55 + posCount * 0.55 - negCount * 0.65
    : 0.4 + negCount * 0.55 + intenseCount * 0.45 - posCount * 0.35;
  target = Math.max(0, Math.min(top, target));

  const levelScores: Record<string, number> = {};
  for (let i = 0; i < levels.length; i++) {
    levelScores[levels[i]] = -Math.pow(i - target, 2) * 1.15;
  }

  const probabilities = softmax(levelScores, 0.75);
  let expected = 0;
  levels.forEach((lvl, i) => {
    expected += i * (probabilities[lvl] ?? 0);
  });
  const value = round(expected, 2);
  const nearestLevel = Math.min(top, Math.max(0, Math.round(value)));

  return {
    type: "rate",
    value,
    level: nearestLevel,
    label: levels[nearestLevel],
    top,
    share: round(top > 0 ? value / top : 0, 3),
    probabilities,
    evidence: Array.from(new Set(evidence)).slice(0, 8),
  };
}

export function runLocalDecisionEngine(inputText: string, questions: DecisionQuestion[]): Record<string, DecisionAnswer> {
  const norm = normalize(inputText);
  const tokens = new Set(tokenize(inputText));
  const answers: Record<string, DecisionAnswer> = {};

  for (const q of questions) {
    if (q.type === "yes_no") {
      answers[q.id] = scoreYesNo(norm, tokens, q);
    } else if (q.type === "pick_one") {
      answers[q.id] = scorePickOne(norm, tokens, q);
    } else {
      answers[q.id] = scoreRate(inputText.toLowerCase(), tokens, q);
    }
  }
  return answers;
}

export async function tryOpenSourceHuggingFace(
  inputText: string,
  questions: DecisionQuestion[]
): Promise<Record<string, DecisionAnswer> | null> {
  const token = process.env.HF_TOKEN;
  if (!token) return null;

  try {
    const answers: Record<string, DecisionAnswer> = {};
    for (const q of questions) {
      if (q.type === "pick_one") {
        const labels = Object.keys(q.options);
        const res = await fetch(
          "https://api-inference.huggingface.co/models/facebook/bart-large-mnli",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              inputs: inputText,
              parameters: { candidate_labels: labels },
            }),
            signal: AbortSignal.timeout(4500),
          }
        );
        if (!res.ok) return null;
        const data = (await res.json()) as { labels?: string[]; scores?: number[] };
        if (!data.labels || !data.scores) return null;

        const probs: Record<string, number> = {};
        data.labels.forEach((lbl, i) => {
          probs[lbl] = round(data.scores![i], 4);
        });
        const topLabel = data.labels[0] ?? "unknown";
        const topProb = data.scores[0] ?? 0;
        const runnerUp = data.labels[1] ?? "none";
        const runnerProb = data.scores[1] ?? 0;

        answers[q.id] = {
          type: "pick_one",
          value: topLabel,
          confidence: round(topProb, 4),
          probabilities: probs,
          runnerUp,
          margin: round(Math.max(0, topProb - runnerProb), 4),
          evidence: {},
        };
      } else {
        const fallback = runLocalDecisionEngine(inputText, [q]);
        answers[q.id] = fallback[q.id];
      }
    }
    return answers;
  } catch {
    return null;
  }
}

export function evaluateGate(
  answers: Record<string, DecisionAnswer>,
  minConfidence: number,
  minMargin: number
): { outcome: GateStatus; reason: string; needsHuman: boolean; minConfidenceSeen: number; minMarginSeen: number | null } {
  const confs: number[] = [];
  const margins: number[] = [];

  for (const ans of Object.values(answers)) {
    if (ans.type === "yes_no") {
      confs.push(ans.confidence);
    } else if (ans.type === "pick_one") {
      confs.push(ans.confidence);
      margins.push(ans.margin);
    }
  }

  const minConf = confs.length ? Math.min(...confs) : 1;
  const minMarg = margins.length ? Math.min(...margins) : null;

  if (minConf < minConfidence) {
    return {
      outcome: "HUMAN_REVIEW",
      reason: `Lowest confidence (${(minConf * 100).toFixed(1)}%) fell below gate (${(minConfidence * 100).toFixed(0)}%).`,
      needsHuman: true,
      minConfidenceSeen: round(minConf, 4),
      minMarginSeen: minMarg !== null ? round(minMarg, 4) : null,
    };
  }

  if (minMarg !== null && minMarg < minMargin) {
    return {
      outcome: "FLAG_MARGIN",
      reason: `Top choice margin (${(minMarg * 100).toFixed(1)}%) is below threshold (${(minMargin * 100).toFixed(0)}%) — model is torn.`,
      needsHuman: true,
      minConfidenceSeen: round(minConf, 4),
      minMarginSeen: round(minMarg, 4),
    };
  }

  return {
    outcome: "AUTO_DECIDE",
    reason: "All answers cleared confidence and margin gates.",
    needsHuman: false,
    minConfidenceSeen: round(minConf, 4),
    minMarginSeen: minMarg !== null ? round(minMarg, 4) : null,
  };
}

export function sanitizeQuestions(raw: unknown): DecisionQuestion[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 12) as DecisionQuestion[];
}

export type { DecisionRequest };
