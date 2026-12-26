import { NextResponse } from "next/server";
import { GEMINI_DECISION_MODEL, GEMINI_DECISIONS_ENDPOINT } from "@/lib/scoring-engine";

export async function GET() {
  const started = performance.now();
  let reachable = false;
  let upstreamStatus: number | null = null;
  let error: string | null = null;

  try {
    // Lightweight edge reachability check (no tokens consumed).
    const res = await fetch(GEMINI_DECISIONS_ENDPOINT, {
      method: "HEAD",
      signal: AbortSignal.timeout(3500),
    });
    upstreamStatus = res.status;
    // Any HTTP response from Google's API edge confirms reachability.
    reachable = true;
  } catch (err) {
    reachable = false;
    error = err instanceof Error ? err.message : "Reachability probe failed.";
  }

  const pingMs = Math.max(1, Math.round(performance.now() - started));

  return NextResponse.json({
    status: reachable ? "active" : "unreachable",
    model: GEMINI_DECISION_MODEL,
    endpoint: GEMINI_DECISIONS_ENDPOINT,
    reachable,
    upstreamStatus,
    pingMs,
    serverKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    outputTokens: 0,
    error,
    checkedAt: new Date().toISOString(),
  });
}
