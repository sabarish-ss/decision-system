"use client";

import { useEffect, useMemo, useState } from "react";
import { USE_CASE_PRESETS } from "@/lib/presets";
import type { DecisionAuditEntry, DecisionQuestion, GateStatus, UseCasePreset } from "@/lib/types";
import { ChevronDown, ChevronUp, Copy } from "lucide-react";

type TabId = "workbench" | "flow" | "benchmark";

interface HealthState {
  status: "active" | "unreachable";
  model: string;
  endpoint: string;
  reachable: boolean;
  pingMs: number;
  serverKeyConfigured: boolean;
  outputTokens: number;
}

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function computeGateClient(
  entry: DecisionAuditEntry,
  minConfidence: number,
  minMargin: number
): { outcome: GateStatus; reason: string; minConf: number; minMarg: number | null } {
  const confs: number[] = [];
  const margins: number[] = [];

  for (const ans of Object.values(entry.answers)) {
    if (ans.type === "yes_no") confs.push(ans.confidence);
    if (ans.type === "pick_one") {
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
      minConf,
      minMarg,
    };
  }
  if (minMarg !== null && minMarg < minMargin) {
    return {
      outcome: "FLAG_MARGIN",
      reason: `Top choice margin (${(minMarg * 100).toFixed(1)}%) is below threshold (${(minMargin * 100).toFixed(0)}%).`,
      minConf,
      minMarg,
    };
  }
  return {
    outcome: "AUTO_DECIDE",
    reason: "All answers cleared confidence and margin gates.",
    minConf,
    minMarg,
  };
}

const BENCHMARK_ROWS = [
  { name: "Logistic Regression (TF-IDF)", accuracy: "98.0%", latency: "0.76s", tokens: "0", note: "1,780 labeled train rows" },
  { name: "Random Forest (TF-IDF)", accuracy: "98.0%", latency: "—", tokens: "0", note: "1,780 labeled train rows" },
  { name: "XGBoost (TF-IDF)", accuracy: "98.0%", latency: "—", tokens: "0", note: "1,780 labeled train rows" },
  { name: "gemini-decision-1 (Zero-Shot)", accuracy: "94.0%", latency: "29.13s", tokens: "29,505", note: "0 labeled train rows" },
  { name: "Hybrid (LR < 0.60 → Decision-1)", accuracy: "98.0%", latency: "9.73s", tokens: "5,737", note: "80.6% fewer tokens" },
];

export default function HomePage() {
  const [tab, setTab] = useState<TabId>("workbench");
  const [selectedPreset, setSelectedPreset] = useState<UseCasePreset>(USE_CASE_PRESETS[0]);
  const [inputText, setInputText] = useState<string>(USE_CASE_PRESETS[0].sampleInputs[0].text);
  const [minConfidence, setMinConfidence] = useState<number>(
    USE_CASE_PRESETS[0].defaultGate.minConfidence
  );
  const [minMargin, setMinMargin] = useState<number>(USE_CASE_PRESETS[0].defaultGate.minMargin);
  const [apiKey, setApiKey] = useState<string>("");
  const [showKeyInput, setShowKeyInput] = useState<boolean>(false);
  const [health, setHealth] = useState<HealthState | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DecisionAuditEntry | null>(null);
  const [auditLog, setAuditLog] = useState<DecisionAuditEntry[]>([]);
  const [showProof, setShowProof] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [monthlyVolume, setMonthlyVolume] = useState<number>(100000);

  useEffect(() => {
    const saved = window.sessionStorage.getItem("gemini_decision_key") || "";
    if (saved) setApiKey(saved);

    fetch("/api/health")
      .then((r) => r.json())
      .then((d: HealthState) => {
        setHealth(d);
        if (!d.serverKeyConfigured && !saved) setShowKeyInput(true);
      })
      .catch(() => {});
  }, []);

  function handleSaveKey(val: string) {
    setApiKey(val);
    if (val.trim()) window.sessionStorage.setItem("gemini_decision_key", val.trim());
    else window.sessionStorage.removeItem("gemini_decision_key");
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
    setInputText(preset.sampleInputs[0]?.text ?? "");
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

  // 0ms client-side gate re-evaluation when sliders move
  const liveGate = useMemo(
    () => (result ? computeGateClient(result, minConfidence, minMargin) : null),
    [result, minConfidence, minMargin]
  );

  const readyToCall = Boolean(health?.serverKeyConfigured) || Boolean(apiKey.trim());
  const verdictColor =
    liveGate?.outcome === "AUTO_DECIDE"
      ? "text-[#34d399]"
      : liveGate?.outcome === "FLAG_MARGIN"
      ? "text-[#fbbf24]"
      : "text-[#f87171]";

  const pureTokens = Math.round(monthlyVolume * (29505 / 50));
  const hybridTokens = Math.round(monthlyVolume * (5737 / 50));
  const savedTokens = Math.max(0, pureTokens - hybridTokens);

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-[#ededef]">
      {/* Header */}
      <header className="border-b border-[#232327]">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold tracking-tight">Decision Systems</span>
            <span className="hidden items-center gap-1.5 font-mono text-xs text-[#8b8b93] sm:inline-flex">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  health?.reachable ? "bg-[#34d399]" : health ? "bg-[#f87171]" : "bg-[#52525b]"
                }`}
              />
              gemini-decision-1
              {health ? ` · ${health.pingMs}ms` : ""}
            </span>
          </div>

          <div className="flex items-center gap-5 text-xs">
            <button
              onClick={() => setShowKeyInput((v) => !v)}
              className={`font-medium transition hover:underline ${
                readyToCall ? "text-[#34d399]" : "text-[#fbbf24]"
              }`}
            >
              {health?.serverKeyConfigured
                ? "Server key ready"
                : apiKey.trim()
                ? "Key set"
                : "Set API key"}
            </button>
            <a
              href="https://github.com/sabarish-ss/decision-system"
              target="_blank"
              rel="noreferrer"
              className="text-[#8b8b93] transition hover:text-[#ededef]"
            >
              Source
            </a>
          </div>
        </div>

        {/* Sub-nav Tabs */}
        <div className="mx-auto flex max-w-6xl gap-6 px-5 text-xs">
          {(["workbench", "flow", "benchmark"] as TabId[]).map((id) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`border-b-2 py-2.5 capitalize transition ${
                tab === id
                  ? "border-[#ededef] text-[#ededef]"
                  : "border-transparent text-[#8b8b93] hover:text-[#ededef]"
              }`}
            >
              {id}
            </button>
          ))}
        </div>

        {/* API Key Drawer */}
        {showKeyInput && (
          <div className="border-t border-[#232327] bg-[#111113]">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-5 py-2.5 text-xs">
              <label htmlFor="api-key-input" className="text-[#8b8b93]">
                Gemini API key for{" "}
                <span className="font-mono text-[#ededef]">gemini-decision-1</span>
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="text-[#ededef] underline decoration-[#52525b] underline-offset-4 hover:decoration-[#ededef]"
              >
                Get key at Google AI Studio ↗
              </a>
              <input
                id="api-key-input"
                type="password"
                value={apiKey}
                onChange={(e) => handleSaveKey(e.target.value)}
                placeholder="AIza..."
                className="min-w-[220px] flex-1 border-b border-[#232327] bg-transparent py-1 font-mono text-xs text-[#ededef] placeholder-[#52525b] focus:border-[#ededef] focus:outline-none"
              />
              <button
                onClick={() => setShowKeyInput(false)}
                className="text-[#8b8b93] hover:text-[#ededef]"
              >
                Hide
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8">
        {/* TAB 1: WORKBENCH */}
        {tab === "workbench" && (
          <div className="panel-enter space-y-6">
            {/* Integrated Live Traversal Strip */}
            <div className="relative overflow-hidden rounded border border-[#232327] bg-[#111113] px-4 py-3">
              {loading && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-[#1a1a1e]">
                  <div className="flow-pulse h-full w-1/4 bg-[#34d399]" />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 text-[11px] sm:grid-cols-5">
                {[
                  { label: "01 Input", val: `${inputText.length} chars` },
                  { label: "02 Transport", val: loading ? "sending..." : result ? "POST /api/decide" : "idle" },
                  { label: "03 Model", val: result ? `${result.tokens} in · 0 out` : "gemini-decision-1" },
                  { label: "04 Gate", val: liveGate ? `≥${pct(minConfidence)} / ≥${pct(minMargin)}` : "ready" },
                  { label: "05 Outcome", val: loading ? "scoring..." : liveGate ? liveGate.outcome : "awaiting run", tone: true },
                ].map((node) => (
                  <div key={node.label} className="min-w-0">
                    <div className="font-mono text-[10px] text-[#52525b]">{node.label}</div>
                    <div
                      className={`tabular mt-0.5 truncate font-mono ${
                        node.tone && liveGate
                          ? liveGate.outcome === "AUTO_DECIDE"
                            ? "text-[#34d399]"
                            : liveGate.outcome === "FLAG_MARGIN"
                            ? "text-[#fbbf24]"
                            : "text-[#f87171]"
                          : "text-[#ededef]"
                      }`}
                    >
                      {node.val}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            {/* Left Rail */}
            <div className="space-y-8 lg:col-span-5">
              <div className="space-y-2">
                <label htmlFor="preset-select" className="block text-xs text-[#8b8b93]">
                  Workflow
                </label>
                <select
                  id="preset-select"
                  value={selectedPreset.id}
                  onChange={(e) => {
                    const found = USE_CASE_PRESETS.find((p) => p.id === e.target.value);
                    if (found) handleSelectPreset(found);
                  }}
                  className="w-full rounded border border-[#232327] bg-[#111113] px-3 py-2 text-sm text-[#ededef] focus:border-[#52525b] focus:outline-none"
                >
                  {USE_CASE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
                <p className="text-xs leading-relaxed text-[#8b8b93]">{selectedPreset.subtitle}</p>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="decision-input" className="text-xs text-[#8b8b93]">
                    Input
                  </label>
                  <div className="flex gap-3">
                    {selectedPreset.sampleInputs.map((sample) => (
                      <button
                        key={sample.label}
                        onClick={() => setInputText(sample.text)}
                        className="text-xs text-[#8b8b93] underline-offset-4 transition hover:text-[#ededef] hover:underline"
                      >
                        {sample.label}
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  id="decision-input"
                  rows={6}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && inputText.trim() && !loading) {
                      void runDecision();
                    }
                  }}
                  placeholder="Paste input text to evaluate..."
                  className="w-full resize-none rounded border border-[#232327] bg-[#111113] p-3 text-sm leading-relaxed text-[#ededef] placeholder-[#52525b] focus:border-[#52525b] focus:outline-none"
                />

                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono text-[11px] text-[#52525b]">Ctrl + Enter to run</span>
                  <button
                    onClick={() => void runDecision()}
                    disabled={loading || !inputText.trim()}
                    className="rounded bg-[#ededef] px-4 py-1.5 text-xs font-medium text-[#0a0a0b] transition hover:bg-white disabled:opacity-40"
                  >
                    {loading ? "Scoring..." : "Run decision"}
                  </button>
                </div>

                {error && (
                  <p className="border-l-2 border-[#f87171] pl-3 text-xs text-[#f87171]">{error}</p>
                )}
              </div>

              <div className="space-y-4 border-t border-[#232327] pt-6">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#8b8b93]">Confidence gate</span>
                    <span className="tabular font-mono text-[#ededef]">{pct(minConfidence)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={0.95}
                    step={0.01}
                    value={minConfidence}
                    onChange={(e) => setMinConfidence(parseFloat(e.target.value))}
                    className="w-full accent-[#ededef]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#8b8b93]">Margin gate</span>
                    <span className="tabular font-mono text-[#ededef]">{pct(minMargin)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.0}
                    max={0.6}
                    step={0.01}
                    value={minMargin}
                    onChange={(e) => setMinMargin(parseFloat(e.target.value))}
                    className="w-full accent-[#ededef]"
                  />
                </div>
                <p className="text-[11px] text-[#52525b]">
                  Sliders re-evaluate the gate locally in 0ms without spending tokens.
                </p>
              </div>
            </div>

            {/* Right Rail */}
            <div className="lg:col-span-7">
              {!result || !liveGate ? (
                <div className="flex h-64 items-center justify-center rounded border border-dashed border-[#232327] text-center">
                  <p className="max-w-xs text-xs leading-relaxed text-[#8b8b93]">
                    No mock results. Add a Gemini API key and run a decision to inspect live
                    probabilities from{" "}
                    <span className="font-mono text-[#ededef]">v1beta/decisions</span>.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#232327] pb-5">
                    <div>
                      <div className={`text-xl font-semibold tracking-tight ${verdictColor}`}>
                        {liveGate.outcome.replace(/_/g, " ")}
                      </div>
                      <p className="mt-1 text-xs text-[#8b8b93]">{liveGate.reason}</p>
                    </div>
                    <div className="tabular font-mono text-xs text-[#8b8b93]">
                      {result.latencyMs}ms · {result.tokens} in · 0 out
                    </div>
                  </div>

                  <div className="divide-y divide-[#232327]">
                    {selectedPreset.questions.map((q: DecisionQuestion) => {
                      const ans = result.answers[q.id];
                      if (!ans) return null;

                      return (
                        <div key={q.id} className="py-5 first:pt-0">
                          <div className="mb-3 flex items-baseline justify-between gap-4">
                            <div>
                              <span className="font-mono text-xs text-[#ededef]">{q.id}</span>
                              <span className="ml-2 text-xs text-[#52525b]">
                                {ans.type === "yes_no"
                                  ? "noul"
                                  : ans.type === "pick_one"
                                  ? "choice"
                                  : "score"}
                              </span>
                            </div>
                            <span className="tabular font-mono text-xs text-[#8b8b93]">
                              {ans.type === "yes_no" &&
                                `${ans.value ? "yes" : "no"} · ${pct(ans.probability)}`}
                              {ans.type === "pick_one" &&
                                `${ans.value.replace(/_/g, " ")} · margin ${pct(ans.margin)}`}
                              {ans.type === "rate" && `${ans.value} / ${ans.top} (${ans.label})`}
                            </span>
                          </div>

                          {ans.type === "yes_no" && (
                            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[#1a1a1e]">
                              <div
                                className="bar-fill h-full w-full bg-[#ededef]"
                                style={{ transform: `scaleX(${ans.probability})` }}
                              />
                              <div
                                className="absolute top-0 h-full w-px bg-[#52525b]"
                                style={{ left: pct(minConfidence) }}
                              />
                            </div>
                          )}

                          {ans.type === "pick_one" && (
                            <div className="space-y-2">
                              {Object.entries(ans.probabilities)
                                .sort((a, b) => b[1] - a[1])
                                .map(([lbl, p]) => (
                                  <div key={lbl} className="grid grid-cols-12 items-center gap-3 text-xs">
                                    <span className="col-span-3 truncate capitalize text-[#8b8b93]">
                                      {lbl.replace(/_/g, " ")}
                                    </span>
                                    <div className="relative col-span-7 h-1.5 overflow-hidden rounded-full bg-[#1a1a1e]">
                                      <div
                                        className={`bar-fill h-full w-full ${
                                          lbl === ans.value ? "bg-[#ededef]" : "bg-[#3f3f46]"
                                        }`}
                                        style={{ transform: `scaleX(${p})` }}
                                      />
                                    </div>
                                    <span className="tabular col-span-2 text-right font-mono text-[#ededef]">
                                      {pct(p)}
                                    </span>
                                  </div>
                                ))}
                            </div>
                          )}

                          {ans.type === "rate" && (
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1a1a1e]">
                              <div
                                className="bar-fill h-full w-full bg-[#ededef]"
                                style={{ transform: `scaleX(${ans.share})` }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Raw API Proof */}
                  <div className="border-t border-[#232327] pt-4">
                    <div className="flex items-center justify-between">
                      <button
                        onClick={() => setShowProof((v) => !v)}
                        className="flex items-center gap-1.5 text-xs text-[#8b8b93] transition hover:text-[#ededef]"
                      >
                        {showProof ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                        Raw API payload &amp; response
                      </button>
                      <button
                        onClick={handleCopyJson}
                        className="flex items-center gap-1 text-xs text-[#8b8b93] transition hover:text-[#ededef]"
                      >
                        <Copy className="h-3 w-3" />
                        {copied ? "Copied" : "Copy JSON"}
                      </button>
                    </div>
                    {showProof && (
                      <pre className="mt-3 max-h-64 overflow-auto rounded border border-[#232327] bg-[#111113] p-3 font-mono text-[11px] leading-relaxed text-[#8b8b93]">
                        {JSON.stringify(
                          {
                            endpoint: result.endpoint,
                            request: result.requestPayload,
                            response: result.rawResponse,
                          },
                          null,
                          2
                        )}
                      </pre>
                    )}
                  </div>

                  {auditLog.length > 1 && (
                    <div className="border-t border-[#232327] pt-4">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="text-[#52525b]">
                            <th className="pb-2 font-normal">Workflow</th>
                            <th className="pb-2 font-normal">Outcome</th>
                            <th className="pb-2 text-right font-normal">Tokens</th>
                            <th className="pb-2 text-right font-normal">Latency</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#232327] font-mono text-[11px]">
                          {auditLog.map((entry) => (
                            <tr key={entry.id} className="text-[#8b8b93]">
                              <td className="py-1.5">{entry.flowId}</td>
                              <td className="py-1.5">{entry.outcome}</td>
                              <td className="tabular py-1.5 text-right">{entry.tokens}</td>
                              <td className="tabular py-1.5 text-right">{entry.latencyMs}ms</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
            </div>
          </div>
        )}

        {/* TAB 2: FLOW TRAVERSAL (SYSTEM DESIGN VIEW) */}
        {tab === "flow" && (
          <div className="panel-enter space-y-8">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold">Hybrid decision architecture</h2>
                <p className="mt-1 text-xs text-[#8b8b93]">
                  System design view: fast classical routing absorbs easy traffic at $0; only
                  uncertain cases escalate to one parallel{" "}
                  <span className="font-mono text-[#ededef]">gemini-decision-1</span> pass.
                </p>
              </div>
              <span className="tabular font-mono text-xs text-[#8b8b93]">
                {selectedPreset.questions.length} heads · 1 HTTP call · 0 output tokens
              </span>
            </div>

            {/* Interactive SVG Architecture Flow */}
            <div className="overflow-x-auto rounded border border-[#232327] bg-[#111113] p-6">
              <svg
                viewBox="0 0 920 260"
                className="mx-auto w-full min-w-[740px] max-w-4xl"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                {/* Connectors */}
                <path d="M120 130 H190" stroke="#3f3f46" strokeWidth="1.5" />
                <path d="M350 105 C390 105, 390 50, 440 50 H710" stroke="#34d399" strokeWidth="1.5" strokeDasharray="4 4" />
                <path d="M350 155 C390 155, 390 175, 440 175" stroke="#fbbf24" strokeWidth="1.5" />
                <path d="M640 175 H710" stroke="#3f3f46" strokeWidth="1.5" />

                {/* Node 1: Input */}
                <rect x="10" y="95" width="110" height="70" rx="6" fill="#0a0a0b" stroke="#232327" />
                <text x="65" y="124" textAnchor="middle" fill="#ededef" fontSize="12" fontWeight="600">
                  Input
                </text>
                <text x="65" y="144" textAnchor="middle" fill="#8b8b93" fontSize="10" fontFamily="monospace">
                  text / pdf / img
                </text>

                {/* Node 2: Classical Fast Path */}
                <rect x="190" y="85" width="160" height="90" rx="6" fill="#0a0a0b" stroke="#34d399" strokeOpacity="0.45" />
                <text x="270" y="114" textAnchor="middle" fill="#ededef" fontSize="12" fontWeight="600">
                  Fast Path (LR)
                </text>
                <text x="270" y="133" textAnchor="middle" fill="#8b8b93" fontSize="10" fontFamily="monospace">
                  TF-IDF · ~1ms · $0
                </text>
                <text x="270" y="152" textAnchor="middle" fill="#34d399" fontSize="10" fontFamily="monospace">
                  80% confident ≥ 0.60
                </text>

                {/* Fast Exit Label */}
                <text x="550" y="40" textAnchor="middle" fill="#34d399" fontSize="10" fontFamily="monospace">
                  confident fast-exit (skips API, saves 80.6% tokens)
                </text>

                {/* Node 3: Decision-1 Parallel Batch */}
                <rect x="440" y="105" width="200" height="135" rx="6" fill="#0a0a0b" stroke="#52525b" />
                <text x="540" y="128" textAnchor="middle" fill="#ededef" fontSize="12" fontWeight="600">
                  gemini-decision-1
                </text>
                <text x="540" y="144" textAnchor="middle" fill="#8b8b93" fontSize="9.5" fontFamily="monospace">
                  POST /v1beta/decisions
                </text>
                <rect x="456" y="158" width="168" height="20" rx="3" fill="#18181b" stroke="#27272a" />
                <text x="540" y="172" textAnchor="middle" fill="#ededef" fontSize="9.5" fontFamily="monospace">
                  noul · P(true) ∈ [0.01, 0.99]
                </text>
                <rect x="456" y="184" width="168" height="20" rx="3" fill="#18181b" stroke="#27272a" />
                <text x="540" y="198" textAnchor="middle" fill="#ededef" fontSize="9.5" fontFamily="monospace">
                  choice · P(k) + margin
                </text>
                <rect x="456" y="210" width="168" height="20" rx="3" fill="#18181b" stroke="#27272a" />
                <text x="540" y="224" textAnchor="middle" fill="#ededef" fontSize="9.5" fontFamily="monospace">
                  score · E[level]
                </text>

                {/* Node 4: Deterministic Gate */}
                <rect x="710" y="25" width="195" height="52" rx="6" fill="#0a0a0b" stroke="#34d399" strokeOpacity="0.6" />
                <text x="807" y="47" textAnchor="middle" fill="#34d399" fontSize="11.5" fontWeight="600">
                  AUTO_DECIDE
                </text>
                <text x="807" y="64" textAnchor="middle" fill="#8b8b93" fontSize="9.5" fontFamily="monospace">
                  conf ≥ {pct(minConfidence)} · margin ≥ {pct(minMargin)}
                </text>

                <rect x="710" y="140" width="195" height="72" rx="6" fill="#0a0a0b" stroke="#fbbf24" strokeOpacity="0.55" />
                <text x="807" y="165" textAnchor="middle" fill="#fbbf24" fontSize="11.5" fontWeight="600">
                  HUMAN_REVIEW / FLAG
                </text>
                <text x="807" y="183" textAnchor="middle" fill="#8b8b93" fontSize="9.5" fontFamily="monospace">
                  {liveGate ? `Live: ${liveGate.outcome}` : "Low conf or tight margin"}
                </text>
                <text x="807" y="199" textAnchor="middle" fill="#52525b" fontSize="9" fontFamily="monospace">
                  logged to JSONL audit
                </text>
              </svg>
            </div>

            {/* Side-by-side System Comparison */}
            <div className="grid grid-cols-1 gap-6 border-t border-[#232327] pt-6 md:grid-cols-2">
              <div className="space-y-2">
                <div className="text-xs font-medium text-[#8b8b93]">Autoregressive chat LLM</div>
                <ul className="space-y-1.5 text-xs leading-relaxed text-[#8b8b93]">
                  <li>• Decodes JSON token-by-token (latency scales with output length)</li>
                  <li>• Risk of truncation, invalid JSON, or regex repair loops</li>
                  <li>• Self-reported &quot;confidence: 9/10&quot; is uncalibrated text</li>
                </ul>
              </div>
              <div className="space-y-2">
                <div className="text-xs font-medium text-[#ededef]">Decision model (gemini-decision-1)</div>
                <ul className="space-y-1.5 text-xs leading-relaxed text-[#8b8b93]">
                  <li>• Zero output tokens — probability heads evaluated in one pass</li>
                  <li>• Structurally valid by contract (no JSON parsing failures)</li>
                  <li>• Calibrated probabilities (0.01–0.99) safe for hard thresholds</li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: BENCHMARK & BEYOND-TICKETS EXPLORER */}
        {tab === "benchmark" && (
          <div className="panel-enter space-y-10">
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold">BBC News 5-class benchmark</h2>
                <p className="mt-1 text-xs text-[#8b8b93]">
                  Verified from{" "}
                  <span className="font-mono text-[#ededef]">
                    benchmark_xgb_rf_lr_vs_decision1.ipynb
                  </span>{" "}
                  (2,225 articles; 50-item held-out evaluation for token &amp; latency comparisons).
                </p>
              </div>

              {/* Visual Accuracy & Token Bars */}
              <div className="space-y-3 rounded border border-[#232327] bg-[#111113] p-5">
                {[
                  { label: "Logistic Regression (TF-IDF)", acc: 0.98, tok: "0 tok", time: "0.76s", color: "bg-[#34d399]" },
                  { label: "Random Forest (TF-IDF)", acc: 0.98, tok: "0 tok", time: "—", color: "bg-[#34d399]" },
                  { label: "XGBoost (TF-IDF)", acc: 0.98, tok: "0 tok", time: "—", color: "bg-[#34d399]" },
                  { label: "gemini-decision-1 (Zero-Shot)", acc: 0.94, tok: "29,505 tok", time: "29.13s", color: "bg-[#8b8b93]" },
                  { label: "Hybrid (LR < 0.60 → Decision-1)", acc: 0.98, tok: "5,737 tok (-80.6%)", time: "9.73s", color: "bg-[#ededef]" },
                ].map((r) => (
                  <div key={r.label} className="grid grid-cols-12 items-center gap-3 text-xs">
                    <span className="col-span-5 truncate text-[#ededef]">{r.label}</span>
                    <div className="col-span-4 h-2 overflow-hidden rounded-full bg-[#1a1a1e]">
                      <div
                        className={`bar-fill h-full w-full ${r.color}`}
                        style={{ transform: `scaleX(${r.acc})` }}
                      />
                    </div>
                    <span className="tabular col-span-3 text-right font-mono text-[11px] text-[#8b8b93]">
                      {(r.acc * 100).toFixed(0)}% · {r.tok}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Volume Projection */}
            <div className="max-w-xl space-y-4 border-t border-[#232327] pt-6">
              <div className="flex justify-between text-xs">
                <span className="text-[#8b8b93]">Monthly volume projection (repo ratio)</span>
                <span className="tabular font-mono text-[#ededef]">
                  {monthlyVolume.toLocaleString()} items/mo
                </span>
              </div>
              <input
                type="range"
                min={5000}
                max={500000}
                step={5000}
                value={monthlyVolume}
                onChange={(e) => setMonthlyVolume(parseInt(e.target.value, 10))}
                className="w-full accent-[#ededef]"
              />
              <div className="grid grid-cols-3 gap-4 border-t border-[#232327] pt-4 text-xs">
                <div>
                  <div className="text-[#8b8b93]">Pure Decision-1</div>
                  <div className="tabular mt-1 font-mono text-sm text-[#ededef]">
                    {(pureTokens / 1_000_000).toFixed(1)}M tok
                  </div>
                </div>
                <div>
                  <div className="text-[#8b8b93]">Hybrid gate</div>
                  <div className="tabular mt-1 font-mono text-sm text-[#ededef]">
                    {(hybridTokens / 1_000_000).toFixed(1)}M tok
                  </div>
                </div>
                <div>
                  <div className="text-[#8b8b93]">Tokens saved</div>
                  <div className="tabular mt-1 font-mono text-sm text-[#34d399]">
                    {(savedTokens / 1_000_000).toFixed(1)}M (80.6%)
                  </div>
                </div>
              </div>
            </div>

            {/* Beyond Tickets: System Design Use-Case Explorer */}
            <div className="space-y-4 border-t border-[#232327] pt-6">
              <div>
                <h3 className="text-sm font-semibold">Where else decision models beat chat LLMs</h3>
                <p className="mt-1 text-xs text-[#8b8b93]">
                  Any high-throughput gate where you need calibrated branching, not generated prose.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  { area: "RAG Verification", rule: "noul: Is claim grounded in retrieved chunk? Drop ungrounded context before generation." },
                  { area: "Agent Tool Guardrails", rule: "noul + choice: Pre-flight check on every tool call before destructive writes execute." },
                  { area: "SRE Incident Routing", rule: "choice + score: Assign P0–P3 severity and owning on-call team from raw stack traces." },
                  { area: "E-Commerce Fraud Gate", rule: "noul: Hold suspicious orders for 3DS challenge when P(fraud) ≥ 0.45." },
                  { area: "Legal Clause Redlining", rule: "choice + score: Flag indemnity, liability caps, and IP transfer risk across PDFs." },
                  { area: "Self-Training Loops", rule: "Use high-confidence Decision-1 labels to retrain free local LR/XGBoost fast paths." },
                ].map((item) => (
                  <div
                    key={item.area}
                    className="rounded border border-[#232327] bg-[#111113] p-4"
                  >
                    <div className="text-xs font-semibold text-[#ededef]">{item.area}</div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#8b8b93]">{item.rule}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
