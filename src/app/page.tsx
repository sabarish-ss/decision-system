"use client";

import { useEffect, useState } from "react";
import { USE_CASE_PRESETS } from "@/lib/presets";
import type { DecisionAuditEntry, DecisionQuestion, UseCasePreset } from "@/lib/types";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function GateBadge({ outcome }: { outcome: DecisionAuditEntry["outcome"] }) {
  if (outcome === "AUTO_DECIDE") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2dba4e]/40 bg-[#2dba4e]/15 px-3 py-1 text-xs font-semibold text-[#3fb950]">
        <CheckCircle2 className="h-3.5 w-3.5" />
        AUTO_DECIDE
      </span>
    );
  }
  if (outcome === "FLAG_MARGIN") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d29922]/40 bg-[#d29922]/15 px-3 py-1 text-xs font-semibold text-[#e3b341]">
        <AlertTriangle className="h-3.5 w-3.5" />
        FLAG_MARGIN
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#f85149]/40 bg-[#f85149]/15 px-3 py-1 text-xs font-semibold text-[#ff7b72]">
      <ShieldCheck className="h-3.5 w-3.5" />
      HUMAN_REVIEW
    </span>
  );
}

export default function HomePage() {
  const [selectedPreset, setSelectedPreset] = useState<UseCasePreset>(USE_CASE_PRESETS[0]);
  const [inputText, setInputText] = useState<string>(USE_CASE_PRESETS[0].sampleInputs[0].text);
  const [minConfidence, setMinConfidence] = useState<number>(
    USE_CASE_PRESETS[0].defaultGate.minConfidence
  );
  const [minMargin, setMinMargin] = useState<number>(USE_CASE_PRESETS[0].defaultGate.minMargin);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DecisionAuditEntry | null>(null);
  const [auditLog, setAuditLog] = useState<DecisionAuditEntry[]>([]);
  const [copied, setCopied] = useState<boolean>(false);

  async function runDecision(
    preset = selectedPreset,
    text = inputText,
    conf = minConfidence,
    marg = minMargin
  ) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          flowId: preset.id,
          inputText: text,
          questions: preset.questions,
          gateConfig: { minConfidence: conf, minMargin: marg },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Decision request failed.");
      } else {
        const entry = data as DecisionAuditEntry;
        setResult(entry);
        setAuditLog((prev) => [entry, ...prev].slice(0, 12));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void runDecision(
      USE_CASE_PRESETS[0],
      USE_CASE_PRESETS[0].sampleInputs[0].text,
      USE_CASE_PRESETS[0].defaultGate.minConfidence,
      USE_CASE_PRESETS[0].defaultGate.minMargin
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSelectPreset(preset: UseCasePreset) {
    setSelectedPreset(preset);
    const sample = preset.sampleInputs[0]?.text ?? "";
    setInputText(sample);
    setMinConfidence(preset.defaultGate.minConfidence);
    setMinMargin(preset.defaultGate.minMargin);
    void runDecision(preset, sample, preset.defaultGate.minConfidence, preset.defaultGate.minMargin);
  }

  function handleCopyJson() {
    if (!result) return;
    void navigator.clipboard.writeText(JSON.stringify(result, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="min-h-screen bg-[#0d1117] text-[#e6edf3]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[#30363d] bg-[#0d1117]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#30363d] bg-[#161b22] text-[#2dba4e]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-[#e6edf3]">
                Decision Systems
              </h1>
              <p className="text-xs text-[#8b949e]">
                Structured Single-Pass Probability Scoring
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 rounded-full border border-[#30363d] bg-[#161b22] px-2.5 py-1 text-xs text-[#8b949e] sm:inline-flex">
              <Cpu className="h-3.5 w-3.5 text-[#2dba4e]" />
              {result?.engine === "hf-bart-large-mnli"
                ? "Open-Source LLM (BART-MNLI)"
                : "Zero-Key Calibrated Engine"}
            </span>
            <a
              href="https://github.com/sabarish-ss/decision-system"
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-[#30363d] bg-[#161b22] px-3 py-1.5 text-xs font-medium text-[#e6edf3] transition hover:border-[#8b949e]"
            >
              GitHub Repo
            </a>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sidebar: Use Cases */}
          <aside className="lg:col-span-3">
            <div className="rounded-lg border border-[#30363d] bg-[#161b22] p-3">
              <div className="mb-2.5 flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8b949e]">
                  Use Cases ({USE_CASE_PRESETS.length})
                </h2>
              </div>
              <div className="space-y-1.5">
                {USE_CASE_PRESETS.map((preset) => {
                  const active = preset.id === selectedPreset.id;
                  return (
                    <button
                      key={preset.id}
                      onClick={() => handleSelectPreset(preset)}
                      className={`w-full rounded-md border px-3 py-2.5 text-left transition ${
                        active
                          ? "border-[#2dba4e]/60 bg-[#2dba4e]/10 text-[#e6edf3]"
                          : "border-transparent bg-transparent text-[#8b949e] hover:border-[#30363d] hover:bg-[#0d1117]/60 hover:text-[#e6edf3]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">{preset.title}</span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-[#8b949e]">
                        {preset.category}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Gate Controls */}
            <div className="mt-4 rounded-lg border border-[#30363d] bg-[#161b22] p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8b949e]">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Confidence Gates
              </div>
              <div className="space-y-4">
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-[#8b949e]">Min Confidence</span>
                    <span className="font-mono text-[#e6edf3]">{pct(minConfidence)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={0.95}
                    step={0.01}
                    value={minConfidence}
                    onChange={(e) => setMinConfidence(parseFloat(e.target.value))}
                    className="w-full accent-[#2dba4e]"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-[#8b949e]">Min Choice Margin</span>
                    <span className="font-mono text-[#e6edf3]">{pct(minMargin)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.0}
                    max={0.6}
                    step={0.01}
                    value={minMargin}
                    onChange={(e) => setMinMargin(parseFloat(e.target.value))}
                    className="w-full accent-[#2dba4e]"
                  />
                </div>
              </div>
            </div>
          </aside>

          {/* Center + Right: Workbench */}
          <section className="space-y-6 lg:col-span-9">
            {/* Input Card */}
            <div className="rounded-lg border border-[#30363d] bg-[#161b22] p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#e6edf3]">
                    {selectedPreset.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#8b949e]">{selectedPreset.subtitle}</p>
                </div>
                <span className="rounded-full border border-[#30363d] bg-[#0d1117] px-2.5 py-0.5 text-[11px] font-mono text-[#8b949e]">
                  {selectedPreset.questions.length} batched questions
                </span>
              </div>

              {/* Sample pills */}
              <div className="mt-4 flex flex-wrap gap-2">
                {selectedPreset.sampleInputs.map((sample) => (
                  <button
                    key={sample.label}
                    onClick={() => {
                      setInputText(sample.text);
                      void runDecision(selectedPreset, sample.text, minConfidence, minMargin);
                    }}
                    className="rounded-full border border-[#30363d] bg-[#0d1117] px-3 py-1 text-xs text-[#8b949e] transition hover:border-[#2dba4e] hover:text-[#e6edf3]"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={4}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Paste any ticket, comment, abstract, prompt, or receipt text..."
                className="mt-3 w-full rounded-md border border-[#30363d] bg-[#0d1117] p-3 text-sm text-[#e6edf3] placeholder-[#8b949e] focus:border-[#2dba4e] focus:outline-none"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#8b949e]">
                  Returns calibrated probabilities with{" "}
                  <span className="font-mono text-[#e6edf3]">0 output tokens</span>.
                </p>
                <button
                  onClick={() => void runDecision()}
                  disabled={loading || !inputText.trim()}
                  className="inline-flex items-center gap-2 rounded-md bg-[#2dba4e] px-4 py-2 text-xs font-semibold text-[#0d1117] transition hover:bg-[#3fb950] disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {loading ? "Scoring..." : "Run Single-Pass Decision"}
                </button>
              </div>

              {error && (
                <div className="mt-3 rounded-md border border-[#f85149]/40 bg-[#f85149]/10 px-3 py-2 text-xs text-[#ff7b72]">
                  {error}
                </div>
              )}
            </div>

            {/* Results */}
            {result && (
              <div className="space-y-4">
                {/* Verdict Banner */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#30363d] bg-[#161b22] px-5 py-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <GateBadge outcome={result.outcome} />
                      <span className="font-mono text-xs text-[#8b949e]">
                        {result.latencyMs} ms
                      </span>
                    </div>
                    <p className="text-xs text-[#8b949e]">{result.reason}</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <div className="rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-1.5 text-center">
                      <div className="text-[10px] uppercase text-[#8b949e]">Min Conf</div>
                      <div className="font-mono font-semibold text-[#e6edf3]">
                        {pct(result.minConfidenceSeen)}
                      </div>
                    </div>
                    {result.minMarginSeen !== null && (
                      <div className="rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-1.5 text-center">
                        <div className="text-[10px] uppercase text-[#8b949e]">Min Margin</div>
                        <div className="font-mono font-semibold text-[#e6edf3]">
                          {pct(result.minMarginSeen)}
                        </div>
                      </div>
                    )}
                    <button
                      onClick={handleCopyJson}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-2 text-xs text-[#8b949e] transition hover:text-[#e6edf3]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copied ? "Copied" : "JSON"}
                    </button>
                  </div>
                </div>

                {/* Answer Cards */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {selectedPreset.questions.map((q: DecisionQuestion) => {
                    const ans = result.answers[q.id];
                    if (!ans) return null;

                    return (
                      <div
                        key={q.id}
                        className="rounded-lg border border-[#30363d] bg-[#161b22] p-4"
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-[#e6edf3]">
                            {q.id}
                          </span>
                          <span className="rounded border border-[#30363d] bg-[#0d1117] px-1.5 py-0.5 font-mono text-[10px] text-[#8b949e]">
                            {ans.type}
                          </span>
                        </div>
                        <p className="mb-3 text-xs text-[#8b949e]">{q.prompt}</p>

                        {ans.type === "yes_no" && (
                          <div className="space-y-2">
                            <div className="flex items-baseline justify-between">
                              <span
                                className={`text-lg font-bold ${
                                  ans.value ? "text-[#3fb950]" : "text-[#8b949e]"
                                }`}
                              >
                                {ans.value ? "YES" : "NO"}
                              </span>
                              <span className="font-mono text-xs text-[#e6edf3]">
                                P(yes) = {pct(ans.probability)}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-[#0d1117]">
                              <div
                                className="h-full rounded-full bg-[#2dba4e] transition-all duration-300"
                                style={{ width: pct(ans.probability) }}
                              />
                            </div>
                            {ans.evidence.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-1">
                                {ans.evidence.map((ev) => (
                                  <span
                                    key={ev}
                                    className="rounded bg-[#0d1117] px-1.5 py-0.5 font-mono text-[10px] text-[#8b949e]"
                                  >
                                    {ev}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {ans.type === "pick_one" && (
                          <div className="space-y-2">
                            <div className="flex items-baseline justify-between">
                              <span className="text-base font-bold capitalize text-[#3fb950]">
                                {ans.value.replace(/_/g, " ")}
                              </span>
                              <span className="font-mono text-[11px] text-[#8b949e]">
                                margin: {pct(ans.margin)}
                              </span>
                            </div>
                            <div className="space-y-1.5 pt-1">
                              {Object.entries(ans.probabilities)
                                .sort((a, b) => b[1] - a[1])
                                .map(([lbl, p]) => (
                                  <div key={lbl} className="space-y-0.5">
                                    <div className="flex justify-between text-[11px]">
                                      <span className="capitalize text-[#e6edf3]">
                                        {lbl.replace(/_/g, " ")}
                                      </span>
                                      <span className="font-mono text-[#8b949e]">{pct(p)}</span>
                                    </div>
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0d1117]">
                                      <div
                                        className={`h-full rounded-full transition-all duration-300 ${
                                          lbl === ans.value ? "bg-[#2dba4e]" : "bg-[#30363d]"
                                        }`}
                                        style={{ width: pct(p) }}
                                      />
                                    </div>
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}

                        {ans.type === "rate" && (
                          <div className="space-y-2">
                            <div className="flex items-baseline justify-between">
                              <span className="text-base font-bold capitalize text-[#e6edf3]">
                                {ans.label}
                              </span>
                              <span className="font-mono text-xs text-[#2dba4e]">
                                {ans.value} / {ans.top}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-[#0d1117]">
                              <div
                                className="h-full rounded-full bg-[#2dba4e] transition-all duration-300"
                                style={{ width: pct(ans.share) }}
                              />
                            </div>
                            <div className="flex justify-between text-[10px] text-[#8b949e]">
                              {Object.entries(ans.probabilities).map(([lvl, p]) => (
                                <div key={lvl} className="text-center">
                                  <div className="font-mono text-[#e6edf3]">{pct(p)}</div>
                                  <div className="capitalize">{lvl}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Audit Log */}
            <div className="rounded-lg border border-[#30363d] bg-[#161b22] p-5">
              <div className="mb-3 flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#2dba4e]" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8b949e]">
                  Live Decision Audit Log ({auditLog.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#30363d] text-[#8b949e]">
                      <th className="py-2 pr-3 font-medium">Flow</th>
                      <th className="py-2 pr-3 font-medium">Outcome</th>
                      <th className="py-2 pr-3 font-medium">Min Conf</th>
                      <th className="py-2 pr-3 font-medium">Latency</th>
                      <th className="py-2 font-medium">Input Preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#30363d]/60">
                    {auditLog.map((entry) => (
                      <tr key={entry.id} className="text-[#e6edf3]">
                        <td className="py-2 pr-3 font-mono text-[11px]">{entry.flowId}</td>
                        <td className="py-2 pr-3">
                          <span
                            className={`font-mono text-[11px] ${
                              entry.outcome === "AUTO_DECIDE"
                                ? "text-[#3fb950]"
                                : entry.outcome === "FLAG_MARGIN"
                                ? "text-[#e3b341]"
                                : "text-[#ff7b72]"
                            }`}
                          >
                            {entry.outcome}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px]">
                          {pct(entry.minConfidenceSeen)}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-[#8b949e]">
                          {entry.latencyMs}ms
                        </td>
                        <td className="max-w-xs truncate py-2 text-[11px] text-[#8b949e]">
                          {entry.inputPreview}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
