import type {
  ChoiceAnswer,
  DecisionAnswer,
  DecisionQuestion,
  DecisionRequest,
  GateStatus,
  ScoreAnswer,
  YesNoAnswer,
} from "./types";

export const GEMINI_DECISIONS_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/decisions";
export const GEMINI_DECISION_MODEL = "gemini-decision-1";

// Mirrors decision_kit/answers.py flexible field resolution for v1beta
const RESULT_KEYS = ["results", "answers", "decisions"] as const;
const NAME_KEYS = ["name", "question", "key", "id"] as const;
const PROB_KEYS = ["noul", "probability", "p_true", "true_probability", "value"] as const;
const PROBS_KEYS = ["probabilities", "probs", "scores", "options", "distribution"] as const;
const CHOICE_KEYS = ["choice", "answer", "selected", "top_choice"] as const;
const SCORE_KEYS = ["score", "expected_score", "expected_value", "value"] as const;
const USAGE_KEYS = ["usage", "usageMetadata", "usage_metadata"] as const;
const TOKEN_KEYS = [
  "total_tokens",
  "totalTokenCount",
  "input_tokens",
  "promptTokenCount",
  "prompt_tokens",
] as const;

function round(n: number, d = 4): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

function firstKey(obj: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const k of keys) {
    if (k in obj && obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return undefined;
}

export function buildApiQuestions(questions: DecisionQuestion[]): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const q of questions) {
    if (q.type === "yes_no") {
      out[q.id] = {
        type: "noul",
        instructions: `Decide yes or no: ${q.prompt}`,
        criteria: {
          true_description: q.prompt,
          false_description: `Not: ${q.prompt}`,
        },
      };
    } else if (q.type === "pick_one") {
      out[q.id] = {
        type: "choice",
        instructions: q.prompt || "Pick the single best matching option.",
        criteria: q.options,
      };
    } else {
      out[q.id] = {
        type: "score",
        instructions: q.prompt || "Rate on the given ordered scale.",
        criteria: q.levels,
      };
    }
  }
  return out;
}

function readTokens(raw: Record<string, unknown>): number {
  const usage = firstKey(raw, USAGE_KEYS);
  if (usage && typeof usage === "object") {
    const val = firstKey(usage as Record<string, unknown>, TOKEN_KEYS);
    if (typeof val === "number") return val;
  }
  const top = firstKey(raw, TOKEN_KEYS);
  return typeof top === "number" ? top : 0;
}

function parseDistribution(val: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!val) return out;
  if (Array.isArray(val)) {
    for (const item of val) {
      if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        const k = String(rec.option ?? rec.name ?? rec.label ?? rec.level ?? rec.key ?? "");
        const p = Number(rec.probability ?? rec.p ?? rec.score ?? rec.value ?? 0);
        if (k && Number.isFinite(p)) out[k] = round(p);
      }
    }
  } else if (typeof val === "object") {
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      const p = Number(v);
      if (Number.isFinite(p)) out[k] = round(p);
    }
  }
  return out;
}

export function parseGeminiDecisionResponse(
  raw: Record<string, unknown>,
  questions: DecisionQuestion[]
): { answers: Record<string, DecisionAnswer>; tokens: number } {
  const qMap = new Map(questions.map((q) => [q.id, q]));
  const rawResults = firstKey(raw, RESULT_KEYS);
  const byName: Record<string, Record<string, unknown>> = {};

  if (Array.isArray(rawResults)) {
    for (const item of rawResults) {
      if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        const name = firstKey(rec, NAME_KEYS);
        if (typeof name === "string") byName[name] = rec;
      }
    }
  } else if (rawResults && typeof rawResults === "object") {
    for (const [k, v] of Object.entries(rawResults as Record<string, unknown>)) {
      if (v && typeof v === "object") byName[k] = v as Record<string, unknown>;
    }
  }

  const answers: Record<string, DecisionAnswer> = {};
  for (const [id, q] of qMap.entries()) {
    const rec = byName[id] ?? {};
    if (q.type === "yes_no") {
      const pRaw = Number(firstKey(rec, PROB_KEYS) ?? 0.5);
      const probability = round(Math.min(0.99, Math.max(0.01, Number.isFinite(pRaw) ? pRaw : 0.5)));
      const value = probability >= 0.5;
      answers[id] = {
        type: "yes_no",
        value,
        probability,
        confidence: round(value ? probability : 1 - probability),
      } satisfies YesNoAnswer;
    } else if (q.type === "pick_one") {
      const probs = parseDistribution(firstKey(rec, PROBS_KEYS));
      const sorted = Object.entries(probs).sort((a, b) => b[1] - a[1]);
      const chosenRaw = firstKey(rec, CHOICE_KEYS);
      const value =
        typeof chosenRaw === "string" && chosenRaw
          ? chosenRaw
          : sorted[0]?.[0] ?? Object.keys(q.options)[0] ?? "unknown";
      const confidence = round(probs[value] ?? sorted[0]?.[1] ?? 0);
      const runnerUp = sorted.find(([k]) => k !== value)?.[0] ?? "none";
      const runnerProb = runnerUp !== "none" ? probs[runnerUp] ?? 0 : 0;
      answers[id] = {
        type: "pick_one",
        value,
        confidence,
        probabilities: probs,
        runnerUp,
        margin: round(Math.max(0, confidence - runnerProb)),
      } satisfies ChoiceAnswer;
    } else {
      const top = Math.max(1, q.levels.length - 1);
      const probs = parseDistribution(firstKey(rec, PROBS_KEYS));
      const sRaw = Number(firstKey(rec, SCORE_KEYS));
      let value = Number.isFinite(sRaw) ? sRaw : 0;
      if (!Number.isFinite(sRaw) && Object.keys(probs).length > 0) {
        value = Object.entries(probs).reduce((acc, [k, p]) => {
          const idx = Number(k);
          return acc + (Number.isFinite(idx) ? idx * p : 0);
        }, 0);
      }
      value = round(Math.min(top, Math.max(0, value)), 2);
      const level = Math.min(top, Math.max(0, Math.round(value)));
      answers[id] = {
        type: "rate",
        value,
        level,
        label: q.levels[level] ?? String(level),
        top,
        share: round(value / top, 3),
        probabilities: probs,
      } satisfies ScoreAnswer;
    }
  }

  return { answers, tokens: readTokens(raw) };
}

export async function callGeminiDecisionApi(params: {
  apiKey: string;
  inputText: string;
  questions: DecisionQuestion[];
}): Promise<{
  answers: Record<string, DecisionAnswer>;
  tokens: number;
  requestPayload: Record<string, unknown>;
  rawResponse: Record<string, unknown>;
}> {
  const requestPayload: Record<string, unknown> = {
    model: GEMINI_DECISION_MODEL,
    input: params.inputText,
    questions: buildApiQuestions(params.questions),
  };

  const res = await fetch(GEMINI_DECISIONS_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": params.apiKey,
    },
    body: JSON.stringify(requestPayload),
    signal: AbortSignal.timeout(45_000),
  });

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    parsed = { raw: text };
  }

  if (!res.ok) {
    const errObj = parsed.error as { message?: string } | undefined;
    const msg = errObj?.message ?? text.slice(0, 300);
    throw new Error(`gemini-decision-1 HTTP ${res.status}: ${msg}`);
  }

  const { answers, tokens } = parseGeminiDecisionResponse(parsed, params.questions);
  return { answers, tokens, requestPayload, rawResponse: parsed };
}

export function evaluateGate(
  answers: Record<string, DecisionAnswer>,
  minConfidence: number,
  minMargin: number,
  alarmLine?: number
): {
  outcome: GateStatus;
  reason: string;
  needsHuman: boolean;
  minConfidenceSeen: number;
  minMarginSeen: number | null;
  triggeredBy: string;
} {
  const confs: number[] = [];
  const margins: number[] = [];
  let alarmHit: { id: string; probability: number } | null = null;
  let weakestId = "all";
  let minConf = 1;
  let minMargId = "all";
  let minMarg: number | null = null;

  for (const [id, ans] of Object.entries(answers)) {
    if (ans.type === "yes_no") {
      confs.push(ans.confidence);
      if (ans.confidence < minConf) {
        minConf = ans.confidence;
        weakestId = id;
      }
      if (
        alarmLine !== undefined &&
        ans.probability >= alarmLine &&
        (!alarmHit || ans.probability > alarmHit.probability)
      ) {
        alarmHit = { id, probability: ans.probability };
      }
    } else if (ans.type === "pick_one") {
      confs.push(ans.confidence);
      if (ans.confidence < minConf) {
        minConf = ans.confidence;
        weakestId = id;
      }
      margins.push(ans.margin);
      if (minMarg === null || ans.margin < minMarg) {
        minMarg = ans.margin;
        minMargId = id;
      }
    }
  }

  if (alarmHit && alarmLine !== undefined) {
    return {
      outcome: "HUMAN_REVIEW",
      reason: `Alarm fired on "${alarmHit.id}": P(yes) = ${(alarmHit.probability * 100).toFixed(1)}% >= alarm line (${(alarmLine * 100).toFixed(0)}%).`,
      needsHuman: true,
      minConfidenceSeen: round(confs.length ? minConf : 1),
      minMarginSeen: minMarg !== null ? round(minMarg) : null,
      triggeredBy: alarmHit.id,
    };
  }

  const effectiveMinConf = confs.length ? minConf : 1;
  if (effectiveMinConf < minConfidence) {
    return {
      outcome: "HUMAN_REVIEW",
      reason: `Lowest confidence on "${weakestId}" (${(effectiveMinConf * 100).toFixed(1)}%) fell below gate (${(minConfidence * 100).toFixed(0)}%).`,
      needsHuman: true,
      minConfidenceSeen: round(effectiveMinConf),
      minMarginSeen: minMarg !== null ? round(minMarg) : null,
      triggeredBy: weakestId,
    };
  }

  if (minMarg !== null && minMarg < minMargin) {
    return {
      outcome: "FLAG_MARGIN",
      reason: `Top choice margin on "${minMargId}" (${(minMarg * 100).toFixed(1)}%) is below threshold (${(minMargin * 100).toFixed(0)}%) — model is torn.`,
      needsHuman: true,
      minConfidenceSeen: round(effectiveMinConf),
      minMarginSeen: round(minMarg),
      triggeredBy: minMargId,
    };
  }

  return {
    outcome: "AUTO_DECIDE",
    reason: "All answers cleared alarm, confidence, and margin gates.",
    needsHuman: false,
    minConfidenceSeen: round(effectiveMinConf),
    minMarginSeen: minMarg !== null ? round(minMarg) : null,
    triggeredBy: "all",
  };
}

const QUESTION_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

export function sanitizeQuestions(raw: unknown): DecisionQuestion[] {
  if (!Array.isArray(raw)) return [];
  const valid: DecisionQuestion[] = [];
  const seen = new Set<string>();

  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    const type = rec.type;
    const prompt = typeof rec.prompt === "string" ? rec.prompt.trim() : "";

    if (!QUESTION_ID_PATTERN.test(id) || seen.has(id)) continue;

    if (type === "yes_no") {
      if (!prompt) continue;
      valid.push({ id, type: "yes_no", prompt });
      seen.add(id);
    } else if (type === "pick_one") {
      if (!rec.options || typeof rec.options !== "object" || Array.isArray(rec.options)) continue;
      const cleanOpts: Record<string, string> = {};
      for (const [k, v] of Object.entries(rec.options as Record<string, unknown>)) {
        const key = k.trim();
        const desc = typeof v === "string" ? v.trim() : "";
        if (key && desc) cleanOpts[key] = desc;
      }
      if (Object.keys(cleanOpts).length < 2) continue;
      valid.push({ id, type: "pick_one", prompt, options: cleanOpts });
      seen.add(id);
    } else if (type === "rate") {
      if (!Array.isArray(rec.levels)) continue;
      const cleanLevels = rec.levels
        .map((l) => (typeof l === "string" ? l.trim() : ""))
        .filter(Boolean);
      if (cleanLevels.length < 2) continue;
      valid.push({ id, type: "rate", prompt, levels: cleanLevels });
      seen.add(id);
    }
  }

  return valid;
}

export type { DecisionRequest };
