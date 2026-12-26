import { NextResponse } from "next/server";
import {
  callGeminiDecisionApi,
  evaluateGate,
  GEMINI_DECISION_MODEL,
  GEMINI_DECISIONS_ENDPOINT,
  sanitizeQuestions,
} from "@/lib/scoring-engine";
import { DecisionAuditEntry, DecisionRequest } from "@/lib/types";

export async function POST(req: Request) {
  const started = performance.now();

  try {
    const headerKey = req.headers.get("x-goog-api-key")?.trim() || "";
    const apiKey = headerKey || process.env.GEMINI_API_KEY?.trim() || "";

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Missing GEMINI_API_KEY. Enter your Gemini API key in the top bar (or configure GEMINI_API_KEY in Vercel env vars) to run live gemini-decision-1 inference.",
          code: "MISSING_API_KEY",
        },
        { status: 401 }
      );
    }

    let body: Partial<DecisionRequest>;
    try {
      body = (await req.json()) as Partial<DecisionRequest>;
    } catch {
      return NextResponse.json(
        { error: "Request body must be valid JSON.", code: "INVALID_JSON" },
        { status: 400 }
      );
    }

    const inputText = typeof body.inputText === "string" ? body.inputText.trim() : "";
    const flowId =
      typeof body.flowId === "string" && body.flowId.trim() ? body.flowId.trim().slice(0, 64) : "custom";
    const questions = sanitizeQuestions(body.questions);

    if (!inputText) {
      return NextResponse.json({ error: "inputText is required.", code: "INVALID_INPUT" }, { status: 400 });
    }
    if (inputText.length > 16000) {
      return NextResponse.json(
        { error: "inputText exceeds 16,000 characters.", code: "INPUT_TOO_LARGE" },
        { status: 400 }
      );
    }
    if (questions.length === 0) {
      return NextResponse.json(
        {
          error:
            "At least one valid question is required (yes_no needs prompt, pick_one needs >=2 options, rate needs >=2 levels).",
          code: "INVALID_QUESTIONS",
        },
        { status: 400 }
      );
    }

    const minConfidence = Math.min(0.99, Math.max(0.1, Number(body.gateConfig?.minConfidence ?? 0.72) || 0.72));
    const minMargin = Math.min(0.9, Math.max(0.0, Number(body.gateConfig?.minMargin ?? 0.18) || 0.18));
    const rawAlarm = (body.gateConfig as { alarmLine?: unknown } | undefined)?.alarmLine;
    const alarmLine =
      rawAlarm !== undefined && Number.isFinite(Number(rawAlarm))
        ? Math.min(0.95, Math.max(0.05, Number(rawAlarm)))
        : undefined;

    const { answers, tokens, requestPayload, rawResponse } = await callGeminiDecisionApi({
      apiKey,
      inputText,
      questions,
    });

    const gate = evaluateGate(answers, minConfidence, minMargin, alarmLine);
    const latencyMs = Math.max(1, Math.round(performance.now() - started));

    const entry: DecisionAuditEntry = {
      id: `dec_${Date.now().toString(36)}`,
      timestamp: new Date().toISOString(),
      flowId,
      model: GEMINI_DECISION_MODEL,
      endpoint: GEMINI_DECISIONS_ENDPOINT,
      latencyMs,
      tokens,
      outputTokens: 0,
      outcome: gate.outcome,
      reason: gate.reason,
      needsHuman: gate.needsHuman,
      minConfidenceSeen: gate.minConfidenceSeen,
      minMarginSeen: gate.minMarginSeen,
      answers,
      inputPreview: inputText.slice(0, 110) + (inputText.length > 110 ? "…" : ""),
      requestPayload,
      rawResponse,
    };

    return NextResponse.json(entry);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Decision API call failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function GET() {
  return NextResponse.json({
    status: "ok",
    model: GEMINI_DECISION_MODEL,
    endpoint: GEMINI_DECISIONS_ENDPOINT,
    serverKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    outputTokens: 0,
  });
}
