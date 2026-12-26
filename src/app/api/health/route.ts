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
    // Treat 404/5xx as degraded rather than falsely reporting "active".
    reachable = res.status !== 404 && res.status < 500;
    if (!reachable) {
      error = `Upstream endpoint returned HTTP ${res.status} on HEAD probe.`;
    }
  } catch (err) {
    reachable = false;
    error = err instanceof Error ? err.message : "Reachability probe failed.";
  }

  const pingMs = Math.max(1, Math.round(performance.now() - started));
  const status = reachable
    ? "active"
    : upstreamStatus !== null
      ? "degraded"
      : "unreachable";

  return NextResponse.json({
    status,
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
