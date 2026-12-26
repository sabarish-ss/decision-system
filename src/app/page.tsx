"use client";

import { useEffect, useMemo, useState } from "react";
import { USE_CASE_PRESETS } from "@/lib/presets";
import { buildApiQuestions } from "@/lib/scoring-engine";
import type { DecisionAuditEntry, DecisionQuestion, GateStatus, UseCasePreset } from "@/lib/types";
import { ChevronDown, ChevronUp, Copy } from "lucide-react";

type TabId = "workbench" | "benchmark";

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
  confLine: number,
  alarmLine: number,
  marginLine: number
): { outcome: GateStatus; reason: string; triggeredBy: string } {
  // 1. Alarm check (lopsided low line for costly misses on yes_no questions)
  for (const [id, ans] of Object.entries(entry.answers)) {
    if (ans.type === "yes_no" && ans.probability >= alarmLine) {
      return {
        outcome: "HUMAN_REVIEW",
        reason: `Alarm fired on "${id}": P(yes) = ${(ans.probability * 100).toFixed(1)}% ≥ alarm line (${(alarmLine * 100).toFixed(0)}%).`,
        triggeredBy: id,
      };
    }
  }

  // 2. Weakest-link confidence check
  for (const [id, ans] of Object.entries(entry.answers)) {
    if ((ans.type === "yes_no" || ans.type === "pick_one") && ans.confidence < confLine) {
      return {
        outcome: "HUMAN_REVIEW",
        reason: `Weakest confidence on "${id}": ${(ans.confidence * 100).toFixed(1)}% < confidence line (${(confLine * 100).toFixed(0)}%).`,
        triggeredBy: id,
      };
    }
  }

  // 3. Choice margin check (model torn between #1 and #2)
  for (const [id, ans] of Object.entries(entry.answers)) {
    if (ans.type === "pick_one" && ans.margin < marginLine) {
      return {
        outcome: "FLAG_MARGIN",
        reason: `Tight margin on "${id}": ${(ans.margin * 100).toFixed(1)}% between "${ans.value}" and "${ans.runnerUp}" (< ${(marginLine * 100).toFixed(0)}%).`,
        triggeredBy: id,
      };
    }
  }

  return {
    outcome: "AUTO_DECIDE",
    reason: "Cleared alarm, confidence, and margin lines.",
    triggeredBy: "all",
  };
}

const BENCHMARK_ROWS = [
  { label: "Logistic Regression (TF-IDF)", acc: 0.98, tok: "0 tok", time: "0.76s", color: "bg-[#34d399]" },
  { label: "Random Forest (TF-IDF)", acc: 0.98, tok: "0 tok", time: "—", color: "bg-[#34d399]" },
  { label: "XGBoost (TF-IDF)", acc: 0.98, tok: "0 tok", time: "—", color: "bg-[#34d399]" },
  { label: "gemini-decision-1 (Zero-Shot)", acc: 0.94, tok: "29,505 tok", time: "29.13s", color: "bg-[#8b8b93]" },
  { label: "Hybrid (LR < 0.60 → Decision-1)", acc: 0.98, tok: "5,737 tok (-80.6%)", time: "9.73s", color: "bg-[#ededef]" },
];

const PATTERNS = [
  { name: "Gate", detail: "Ask once → act if sure, else human review. (UC1)" },
  { name: "Chain + early exit", detail: "Cheap screen first; detailed step only when needed. (UC1, UC3)" },
  { name: "Rules + model", detail: "Model reads fuzzy inputs (receipts); Python enforces exact limits. (UC5)" },
  { name: "Dynamic questions", detail: "Detect topics first, then ask follow-ups only for mentioned ones. (UC6)" },
  { name: "Judge + retry", detail: "Decision model grades another model's answer before showing it. (UC4)" },
  { name: "Alarm line", detail: "Deliberately low threshold (e.g. 0.30) when a miss is costly. (UC2)" },
];

export default function HomePage() {
  const [tab, setTab] = useState<TabId>("workbench");
  const [selectedPreset, setSelectedPreset] = useState<UseCasePreset>(USE_CASE_PRESETS[0]);
  const [inputText, setInputText] = useState<string>(USE_CASE_PRESETS[0].sampleInputs[0].text);
  const [confLine, setConfLine] = useState<number>(USE_CASE_PRESETS[0].defaultGate.minConfidence);
  const [alarmLine, setAlarmLine] = useState<number>(0.45);
  const [marginLine, setMarginLine] = useState<number>(USE_CASE_PRESETS[0].defaultGate.minMargin);
  const [apiKey, setApiKey] = useState<string>("");
  const [showKeyInput, setShowKeyInput] = useState<boolean>(false);
  const [showSchema, setShowSchema] = useState<boolean>(false);
  const [showProof, setShowProof] = useState<boolean>(false);
  const [health, setHealth] = useState<HealthState | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DecisionAuditEntry | null>(null);
  const [auditLog, setAuditLog] = useState<DecisionAuditEntry[]>([]);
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

  async function runDecision() {
    setLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (apiKey.trim()) headers["x-goog-api-key"] = apiKey.trim();

      const res = await fetch("/api/decide", {
        method: "POST",
        headers,
        body: JSON.stringify({
          flowId: selectedPreset.id,
          inputText,
          questions: selectedPreset.questions,
          gateConfig: { minConfidence: confLine, minMargin: marginLine },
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
    setConfLine(preset.defaultGate.minConfidence);
    setMarginLine(preset.defaultGate.minMargin);
    setError(null);
  }

  function handleCopyJson() {
    if (!result) return;
    void navigator.clipboard.writeText(JSON.stringify(result.rawResponse, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const liveGate = useMemo(
    () => (result ? computeGateClient(result, confLine, alarmLine, marginLine) : null),
    [result, confLine, alarmLine, marginLine]
  );

  const schemaPreview = useMemo(
    () => buildApiQuestions(selectedPreset.questions),
    [selectedPreset]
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
              gemini-decision-1{health ? ` · ${health.pingMs}ms` : ""}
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

        {/* Clean 2-tab nav: Workbench + Benchmark */}
        <div className="mx-auto flex max-w-6xl gap-6 px-5 text-xs">
          {(["workbench", "benchmark"] as TabId[]).map((id) => (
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
        {/* TAB 1: UNIFIED WORKBENCH */}
        {tab === "workbench" && (
          <div className="panel-enter space-y-8">
            {/* Live Single-Pass Traversal Pulse Strip (no TF-IDF) */}
            <div className="relative overflow-hidden rounded border border-[#232327] bg-[#111113] px-4 py-3">
              {loading && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-[#1a1a1e]">
                  <div className="flow-pulse h-full w-1/4 bg-[#34d399]" />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 text-[11px] sm:grid-cols-5">
                {[
                  { label: "01 Input", val: `${inputText.length} chars` },
                  {
                    label: "02 Request",
                    val: loading
                      ? "sending..."
                      : `${selectedPreset.questions.length} Qs · 1 call`,
                  },
                  {
                    label: "03 gemini-decision-1",
                    val: result ? `${result.tokens} in · 0 out · ${result.latencyMs}ms` : "v1beta/decisions",
                  },
                  {
                    label: "04 Lopsided lines",
                    val: `alarm ≥${pct(alarmLine)} · conf ≥${pct(confLine)}`,
                  },
                  {
                    label: "05 Outcome",
                    val: loading ? "scoring..." : liveGate ? liveGate.outcome : "awaiting run",
                    tone: true,
                  },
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

            {/* Split Pane */}
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
              {/* Left Rail: Preset, Input, Schema Preview, Lopsided Lines */}
              <div className="space-y-6 lg:col-span-5">
                <div className="space-y-2">
                  <label htmlFor="preset-select" className="block text-xs text-[#8b8b93]">
                    Use case (from repo notebooks)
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
                  <p className="text-xs leading-relaxed text-[#8b8b93]">
                    {selectedPreset.subtitle}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="decision-input" className="text-xs text-[#8b8b93]">
                      Input
                    </label>
                    <div className="flex flex-wrap gap-3">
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
                    rows={5}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && inputText.trim() && !loading) {
                        void runDecision();
                      }
                    }}
                    placeholder="Paste input text to send to POST /v1beta/decisions..."
                    className="w-full resize-none rounded border border-[#232327] bg-[#111113] p-3 text-sm leading-relaxed text-[#ededef] placeholder-[#52525b] focus:border-[#52525b] focus:outline-none"
                  />

                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono text-[11px] text-[#52525b]">Ctrl + Enter</span>
                    <button
                      onClick={() => void runDecision()}
                      disabled={loading || !inputText.trim()}
                      className="rounded bg-[#ededef] px-4 py-1.5 text-xs font-medium text-[#0a0a0b] transition hover:bg-white disabled:opacity-40"
                    >
                      {loading ? "Calling API..." : "Run decision"}
                    </button>
                  </div>

                  {error && (
                    <p className="border-l-2 border-[#f87171] pl-3 text-xs text-[#f87171]">
                      {error}
                    </p>
                  )}
                </div>

                {/* Lopsided Lines (from decision_kit/gates.py) */}
                <div className="space-y-4 border-t border-[#232327] pt-5">
                  <div className="text-xs text-[#8b8b93]">
                    Lopsided lines <span className="font-mono text-[#52525b]">(gates.py)</span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#8b8b93]">Alarm line (yes_no misses are costly)</span>
                      <span className="tabular font-mono text-[#ededef]">{pct(alarmLine)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.15}
                      max={0.9}
                      step={0.01}
                      value={alarmLine}
                      onChange={(e) => setAlarmLine(parseFloat(e.target.value))}
                      className="w-full accent-[#fbbf24]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#8b8b93]">Confidence line (auto-act floor)</span>
                      <span className="tabular font-mono text-[#ededef]">{pct(confLine)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={0.95}
                      step={0.01}
                      value={confLine}
                      onChange={(e) => setConfLine(parseFloat(e.target.value))}
                      className="w-full accent-[#ededef]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#8b8b93]">Choice margin (#1 minus #2)</span>
                      <span className="tabular font-mono text-[#ededef]">{pct(marginLine)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.0}
                      max={0.6}
                      step={0.01}
                      value={marginLine}
                      onChange={(e) => setMarginLine(parseFloat(e.target.value))}
                      className="w-full accent-[#ededef]"
                    />
                  </div>
                </div>

                {/* Inline API Question Schema Preview */}
                <div className="border-t border-[#232327] pt-4">
                  <button
                    onClick={() => setShowSchema((v) => !v)}
                    className="flex w-full items-center justify-between text-xs text-[#8b8b93] transition hover:text-[#ededef]"
                  >
                    <span>Inspect exact API question schema (noul / choice / score)</span>
                    {showSchema ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  {showSchema && (
                    <pre className="mt-3 max-h-60 overflow-auto rounded border border-[#232327] bg-[#111113] p-3 font-mono text-[11px] leading-relaxed text-[#8b8b93]">
                      {JSON.stringify(
                        {
                          model: "gemini-decision-1",
                          questions: schemaPreview,
                        },
                        null,
                        2
                      )}
                    </pre>
                  )}
                </div>
              </div>

              {/* Right Rail: Live Probabilities, explain() Trail, Raw Proof */}
              <div className="lg:col-span-7">
                {!result || !liveGate ? (
                  <div className="space-y-5 rounded border border-[#232327] bg-[#111113] p-6">
                    <div>
                      <h2 className="text-sm font-semibold">How the Decisions API works</h2>
                      <p className="mt-1 text-xs leading-relaxed text-[#8b8b93]">
                        Send one input plus a batch of questions to{" "}
                        <span className="font-mono text-[#ededef]">
                          POST /v1beta/decisions
                        </span>
                        . It returns calibrated probabilities with{" "}
                        <span className="font-mono text-[#ededef]">0 output tokens</span> — no
                        generated JSON, no parsing bugs.
                      </p>
                    </div>
                    <div className="divide-y divide-[#232327] text-xs">
                      <div className="flex justify-between gap-4 py-2.5">
                        <span className="font-mono text-[#ededef]">noul (yes_no)</span>
                        <span className="text-right text-[#8b8b93]">
                          True/false rule → P(yes) ∈ [0.01, 0.99]
                        </span>
                      </div>
                      <div className="flex justify-between gap-4 py-2.5">
                        <span className="font-mono text-[#ededef]">choice (pick_one)</span>
                        <span className="text-right text-[#8b8b93]">
                          Best of N options → P per option + margin
                        </span>
                      </div>
                      <div className="flex justify-between gap-4 py-2.5">
                        <span className="font-mono text-[#ededef]">score (rate)</span>
                        <span className="text-right text-[#8b8b93]">
                          Ordered rubric scale → weighted expected level
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#52525b]">
                      No mock results. Add a Gemini API key above and click Run decision to see
                      live output.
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
                                  `${ans.value ? "yes" : "no"} · P(yes) ${pct(ans.probability)}`}
                                {ans.type === "pick_one" &&
                                  `${ans.value.replace(/_/g, " ")} · margin ${pct(ans.margin)}`}
                                {ans.type === "rate" &&
                                  `${ans.value} / ${ans.top} (${ans.label})`}
                              </span>
                            </div>

                            {ans.type === "yes_no" && (
                              <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[#1a1a1e]">
                                <div
                                  className="bar-fill h-full w-full bg-[#ededef]"
                                  style={{ transform: `scaleX(${ans.probability})` }}
                                />
                                <div
                                  className="absolute top-0 h-full w-px bg-[#fbbf24]"
                                  style={{ left: pct(alarmLine) }}
                                  title="Alarm line"
                                />
                              </div>
                            )}

                            {ans.type === "pick_one" && (
                              <div className="space-y-2">
                                {Object.entries(ans.probabilities)
                                  .sort((a, b) => b[1] - a[1])
                                  .map(([lbl, p]) => (
                                    <div
                                      key={lbl}
                                      className="grid grid-cols-12 items-center gap-3 text-xs"
                                    >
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
                                        <div
                                          className="absolute top-0 h-full w-px bg-[#52525b]"
                                          style={{ left: pct(confLine) }}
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
                              <th className="pb-2 font-normal">Use case</th>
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

            {/* Patterns from docs/02-orchestration.md & docs/03-use-cases.md */}
            <div className="space-y-4 border-t border-[#232327] pt-8">
              <div className="text-xs text-[#8b8b93]">
                Orchestration patterns from{" "}
                <span className="font-mono text-[#ededef]">docs/02-orchestration.md</span>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {PATTERNS.map((p) => (
                  <div
                    key={p.name}
                    className="rounded border border-[#232327] bg-[#111113] p-4"
                  >
                    <div className="text-xs font-semibold text-[#ededef]">{p.name}</div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#8b8b93]">{p.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: BENCHMARK */}
        {tab === "benchmark" && (
          <div className="panel-enter space-y-10">
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold">BBC News 5-class benchmark</h2>
                <p className="mt-1 text-xs text-[#8b8b93]">
                  Verified from{" "}
                  <span className="font-mono text-[#ededef]">
                    notebooks/labs/04-benchmark-xgb-rf-lr-vs-decision1.ipynb
                  </span>{" "}
                  (2,225 articles; 50-item held-out evaluation for token &amp; latency comparisons).
                </p>
              </div>

              <div className="space-y-3 rounded border border-[#232327] bg-[#111113] p-5">
                {BENCHMARK_ROWS.map((r) => (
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
          </div>
        )}
      </main>
    </div>
  );
}
