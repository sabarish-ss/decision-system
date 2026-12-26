"use client";

import { useEffect, useState } from "react";
import { USE_CASE_PRESETS } from "@/lib/presets";
import type { DecisionAuditEntry, DecisionQuestion, UseCasePreset } from "@/lib/types";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  KeyRound,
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
  const [apiKey, setApiKey] = useState<string>("");
  const [showKeyInput, setShowKeyInput] = useState<boolean>(false);
  const [serverKeyConfigured, setServerKeyConfigured] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DecisionAuditEntry | null>(null);
  const [auditLog, setAuditLog] = useState<DecisionAuditEntry[]>([]);
  const [showProof, setShowProof] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    const saved = window.sessionStorage.getItem("gemini_decision_key") || "";
    if (saved) setApiKey(saved);

    fetch("/api/decide")
      .then((r) => r.json())
      .then((d: { serverKeyConfigured?: boolean }) => {
        setServerKeyConfigured(Boolean(d.serverKeyConfigured));
        if (!d.serverKeyConfigured && !saved) {
          setShowKeyInput(true);
        }
      })
      .catch(() => {});
  }, []);

  function handleSaveKey(val: string) {
    setApiKey(val);
    if (val.trim()) {
      window.sessionStorage.setItem("gemini_decision_key", val.trim());
    } else {
      window.sessionStorage.removeItem("gemini_decision_key");
    }
  }

  async function runDecision(
    preset = selectedPreset,
    text = inputText,
    conf = minConfidence,
    marg = minMargin
  ) {
    setLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (apiKey.trim()) headers["x-goog-api-key"] = apiKey.trim();

      const res = await fetch("/api/decide", {
        method: "POST",
        headers,
        body: JSON.stringify({
          flowId: preset.id,
          inputText: text,
          questions: preset.questions,
          gateConfig: { minConfidence: conf, minMargin: marg },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Inference request failed.");
        if (data.code === "MISSING_API_KEY") setShowKeyInput(true);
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

  function handleSelectPreset(preset: UseCasePreset) {
    setSelectedPreset(preset);
    const sample = preset.sampleInputs[0]?.text ?? "";
    setInputText(sample);
    setMinConfidence(preset.defaultGate.minConfidence);
    setMinMargin(preset.defaultGate.minMargin);
    setError(null);
  }

  function handleCopyJson() {
    if (!result) return;
    void navigator.clipboard.writeText(JSON.stringify(result.rawResponse, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const readyToCall = serverKeyConfigured || Boolean(apiKey.trim());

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
                Live <span className="font-mono text-[#e6edf3]">gemini-decision-1</span> Inference
                · 0 Output Tokens
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-[#30363d] bg-[#161b22] px-2.5 py-1 font-mono text-[11px] text-[#8b949e] sm:inline-flex">
              <Cpu className="h-3.5 w-3.5 text-[#2dba4e]" />
              v1beta/decisions
            </span>
            <button
              onClick={() => setShowKeyInput((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                readyToCall
                  ? "border-[#2dba4e]/40 bg-[#2dba4e]/10 text-[#3fb950]"
                  : "border-[#d29922]/50 bg-[#d29922]/10 text-[#e3b341]"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              {serverKeyConfigured ? "Server Key Active" : apiKey.trim() ? "Key Set" : "Add API Key"}
            </button>
            <a
              href="https://github.com/sabarish-ss/decision-system"
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-[#30363d] bg-[#161b22] px-3 py-1.5 text-xs font-medium text-[#e6edf3] transition hover:border-[#8b949e]"
            >
              GitHub
            </a>
          </div>
        </div>

        {/* Optional In-Browser API Key Drawer */}
        {showKeyInput && (
          <div className="border-t border-[#30363d] bg-[#161b22] px-4 py-3 sm:px-6">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3">
              <span className="text-xs text-[#8b949e]">
                Live inference requires a{" "}
                <span className="font-mono text-[#e6edf3]">GEMINI_API_KEY</span> (stored only in
                this tab&apos;s sessionStorage, never logged):
              </span>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => handleSaveKey(e.target.value)}
                placeholder="AIza..."
                className="min-w-[260px] flex-1 rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-1.5 font-mono text-xs text-[#e6edf3] placeholder-[#8b949e] focus:border-[#2dba4e] focus:outline-none"
              />
              <button
                onClick={() => setShowKeyInput(false)}
                className="rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-1.5 text-xs text-[#e6edf3] hover:border-[#8b949e]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sidebar */}
          <aside className="lg:col-span-3">
            <div className="rounded-lg border border-[#30363d] bg-[#161b22] p-3">
              <h2 className="mb-2.5 px-1 text-xs font-semibold uppercase tracking-wider text-[#8b949e]">
                Use Cases ({USE_CASE_PRESETS.length})
              </h2>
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
                      <div className="text-xs font-semibold">{preset.title}</div>
                      <p className="mt-0.5 text-[11px] text-[#8b949e]">{preset.category}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Confidence Gates */}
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

          {/* Workbench */}
          <section className="space-y-6 lg:col-span-9">
            <div className="rounded-lg border border-[#30363d] bg-[#161b22] p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#e6edf3]">
                    {selectedPreset.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#8b949e]">{selectedPreset.subtitle}</p>
                </div>
                <span className="rounded-full border border-[#30363d] bg-[#0d1117] px-2.5 py-0.5 font-mono text-[11px] text-[#8b949e]">
                  {selectedPreset.questions.length} batched questions (noul / choice / score)
                </span>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {selectedPreset.sampleInputs.map((sample) => (
                  <button
                    key={sample.label}
                    onClick={() => setInputText(sample.text)}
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
                placeholder="Paste input text to send directly to gemini-decision-1..."
                className="mt-3 w-full rounded-md border border-[#30363d] bg-[#0d1117] p-3 text-sm text-[#e6edf3] placeholder-[#8b949e] focus:border-[#2dba4e] focus:outline-none"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#8b949e]">
                  Real inference only — zero heuristics, zero mock fallbacks.
                </p>
                <button
                  onClick={() => void runDecision()}
                  disabled={loading || !inputText.trim()}
                  className="inline-flex items-center gap-2 rounded-md bg-[#2dba4e] px-4 py-2 text-xs font-semibold text-[#0d1117] transition hover:bg-[#3fb950] disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {loading ? "Calling gemini-decision-1..." : "Call Live Decision API"}
                </button>
              </div>

              {error && (
                <div className="mt-3 rounded-md border border-[#f85149]/40 bg-[#f85149]/10 px-3 py-2 text-xs text-[#ff7b72]">
                  {error}
                </div>
              )}
            </div>

            {result && (
              <div className="space-y-4">
                {/* Gate Verdict */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#30363d] bg-[#161b22] px-5 py-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <GateBadge outcome={result.outcome} />
                      <span className="font-mono text-xs text-[#3fb950]">{result.model}</span>
                      <span className="font-mono text-xs text-[#8b949e]">
                        {result.latencyMs} ms · {result.tokens} input tokens · 0 output tokens
                      </span>
                    </div>
                    <p className="text-xs text-[#8b949e]">{result.reason}</p>
                  </div>
                  <button
                    onClick={handleCopyJson}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-2 text-xs text-[#8b949e] transition hover:text-[#e6edf3]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copied ? "Copied Raw" : "Copy Raw"}
                  </button>
                </div>

                {/* Probability Cards */}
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
                            {ans.type === "yes_no"
                              ? "noul"
                              : ans.type === "pick_one"
                              ? "choice"
                              : "score"}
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
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Live Inference Proof */}
                <div className="rounded-lg border border-[#30363d] bg-[#161b22] p-4">
                  <button
                    onClick={() => setShowProof((v) => !v)}
                    className="flex w-full items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#8b949e]"
                  >
                    <span>Live Inference Proof (Endpoint + Request + Raw Google JSON)</span>
                    {showProof ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                  {showProof && (
                    <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <div className="mb-1 font-mono text-[10px] uppercase text-[#8b949e]">
                          POST {result.endpoint}
                        </div>
                        <pre className="max-h-60 overflow-auto rounded-md border border-[#30363d] bg-[#0d1117] p-3 font-mono text-[11px] text-[#e6edf3]">
                          {JSON.stringify(result.requestPayload, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <div className="mb-1 font-mono text-[10px] uppercase text-[#8b949e]">
                          Raw Response JSON
                        </div>
                        <pre className="max-h-60 overflow-auto rounded-md border border-[#30363d] bg-[#0d1117] p-3 font-mono text-[11px] text-[#3fb950]">
                          {JSON.stringify(result.rawResponse, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Audit Log */}
            {auditLog.length > 0 && (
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
                        <th className="py-2 pr-3 font-medium">Model</th>
                        <th className="py-2 pr-3 font-medium">Outcome</th>
                        <th className="py-2 pr-3 font-medium">Tokens</th>
                        <th className="py-2 pr-3 font-medium">Latency</th>
                        <th className="py-2 font-medium">Input Preview</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#30363d]/60">
                      {auditLog.map((entry) => (
                        <tr key={entry.id} className="text-[#e6edf3]">
                          <td className="py-2 pr-3 font-mono text-[11px]">{entry.flowId}</td>
                          <td className="py-2 pr-3 font-mono text-[11px] text-[#3fb950]">
                            {entry.model}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[11px]">{entry.outcome}</td>
                          <td className="py-2 pr-3 font-mono text-[11px]">{entry.tokens}</td>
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
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
