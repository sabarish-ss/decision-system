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
          <div className="panel-enter grid grid-cols-1 gap-10 lg:grid-cols-12">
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
        )}

        {/* TAB 2: FLOW TRAVERSAL */}
        {tab === "flow" && (
          <div className="panel-enter space-y-6">
            <div>
              <h2 className="text-base font-semibold">Single-pass decision traversal</h2>
              <p className="mt-1 text-xs text-[#8b8b93]">
                All questions are evaluated in parallel over one shared input inside a single{" "}
                <span className="font-mono text-[#ededef]">POST /v1beta/decisions</span> call.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
              {[
                {
                  step: "01",
                  title: "Input",
                  detail: result ? `${result.inputPreview}` : `${inputText.length} chars queued`,
                },
                {
                  step: "02",
                  title: "Fast path",
                  detail: "Classical ML (LR / TF-IDF) handles confident 80% at $0",
                },
                {
                  step: "03",
                  title: "Decision-1 batch",
                  detail: `${selectedPreset.questions.length} questions · 1 call · 0 output tokens`,
                },
                {
                  step: "04",
                  title: "Policy gate",
                  detail: `conf ≥ ${pct(minConfidence)} · margin ≥ ${pct(minMargin)}`,
                },
                {
                  step: "05",
                  title: "Outcome",
                  detail: liveGate ? liveGate.outcome : "Awaiting live run",
                },
              ].map((node) => (
                <div
                  key={node.step}
                  className="rounded border border-[#232327] bg-[#111113] p-4"
                >
                  <div className="font-mono text-[11px] text-[#52525b]">{node.step}</div>
                  <div className="mt-1 text-sm font-medium text-[#ededef]">{node.title}</div>
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[#8b8b93]">
                    {node.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: BENCHMARK */}
        {tab === "benchmark" && (
          <div className="panel-enter space-y-8">
            <div>
              <h2 className="text-base font-semibold">BBC News 5-class benchmark</h2>
              <p className="mt-1 text-xs text-[#8b8b93]">
                Verified results from{" "}
                <span className="font-mono text-[#ededef]">
                  benchmark_xgb_rf_lr_vs_decision1.ipynb
                </span>{" "}
                (2,225 articles; 50-article held-out evaluation for token &amp; latency numbers).
              </p>
            </div>

            <div className="overflow-x-auto border-y border-[#232327]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#232327] text-[#52525b]">
                    <th className="py-3 pr-4 font-normal">Approach</th>
                    <th className="py-3 pr-4 font-normal">Accuracy</th>
                    <th className="py-3 pr-4 font-normal">Wall time</th>
                    <th className="py-3 pr-4 font-normal">Tokens (50 items)</th>
                    <th className="py-3 font-normal">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232327]">
                  {BENCHMARK_ROWS.map((row) => (
                    <tr key={row.name} className="text-[#ededef]">
                      <td className="py-3 pr-4 font-medium">{row.name}</td>
                      <td className="tabular py-3 pr-4 font-mono">{row.accuracy}</td>
                      <td className="tabular py-3 pr-4 font-mono text-[#8b8b93]">{row.latency}</td>
                      <td className="tabular py-3 pr-4 font-mono text-[#8b8b93]">{row.tokens}</td>
                      <td className="py-3 text-[#8b8b93]">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="max-w-xl space-y-4">
              <div className="flex justify-between text-xs">
                <span className="text-[#8b8b93]">Monthly volume projection</span>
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
          </div>
        )}
      </main>
    </div>
  );
}
