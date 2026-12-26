import { NextResponse } from "next/server";
import {
  evaluateGate,
  runLocalDecisionEngine,
  sanitizeQuestions,
  tryOpenSourceHuggingFace,
} from "@/lib/scoring-engine";
import { DecisionAuditEntry, DecisionRequest } from "@/lib/types";

export async function POST(req: Request) {
  const started = performance.now();

  try {
    const body = (await req.json()) as Partial<DecisionRequest>;
    const inputText = typeof body.inputText === "string" ? body.inputText.trim() : "";
    const flowId = typeof body.flowId === "string" && body.flowId.trim() ? body.flowId.trim() : "custom";
    const questions = sanitizeQuestions(body.questions);

    if (!inputText) {
      return NextResponse.json({ error: "inputText is required." }, { status: 400 });
    }
    if (inputText.length > 8000) {
      return NextResponse.json({ error: "inputText exceeds 8,000 characters." }, { status: 400 });
    }
    if (questions.length === 0) {
      return NextResponse.json({ error: "At least one question is required." }, { status: 400 });
    }

    const minConfidence = Math.min(0.99, Math.max(0.1, body.gateConfig?.minConfidence ?? 0.72));
    const minMargin = Math.min(0.9, Math.max(0.0, body.gateConfig?.minMargin ?? 0.18));

    const hfAnswers = await tryOpenSourceHuggingFace(inputText, questions);
    const engine: DecisionAuditEntry["engine"] = hfAnswers
      ? "hf-bart-large-mnli"
      : "calibrated-local-v1";
    const answers = hfAnswers ?? runLocalDecisionEngine(inputText, questions);

    const gate = evaluateGate(answers, minConfidence, minMargin);
    const latencyMs = Math.max(1, Math.round(performance.now() - started));

    const entry: DecisionAuditEntry = {
      id: `dec_${Date.now().toString(36)}`,
      timestamp: new Date().toISOString(),
      flowId,
      engine,
      latencyMs,
      outcome: gate.outcome,
      reason: gate.reason,
      needsHuman: gate.needsHuman,
      minConfidenceSeen: gate.minConfidenceSeen,
      minMarginSeen: gate.minMarginSeen,
      answers,
      inputPreview: inputText.slice(0, 110) + (inputText.length > 110 ? "…" : ""),
    };

    return NextResponse.json(entry);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid request payload.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function GET() {
  return NextResponse.json({
    status: "ok",
    engines: ["calibrated-local-v1", "hf-bart-large-mnli"],
    hfConfigured: Boolean(process.env.HF_TOKEN),
  });
}
