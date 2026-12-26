import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildApiQuestions,
  evaluateGate,
  parseGeminiDecisionResponse,
  sanitizeQuestions,
} from "../src/lib/scoring-engine.ts";
import type { DecisionQuestion } from "../src/lib/types.ts";

describe("scoring-engine", () => {
  it("buildApiQuestions emits object criteria for noul", () => {
    const qs: DecisionQuestion[] = [
      { id: "urgent", type: "yes_no", prompt: "Customer is blocked" },
      { id: "team", type: "pick_one", prompt: "Route team", options: { billing: "pay", tech: "bug" } },
      { id: "mood", type: "rate", prompt: "Rate mood", levels: ["calm", "upset", "furious"] },
    ];
    const built = buildApiQuestions(qs);
    assert.equal(built.urgent.type, "noul");
    assert.deepEqual(built.urgent.criteria, {
      true_description: "Customer is blocked",
      false_description: "Not: Customer is blocked",
    });
    assert.equal(built.team.type, "choice");
    assert.equal(built.mood.type, "score");
  });

  it("sanitizeQuestions drops malformed entries and enforces unique IDs", () => {
    const out = sanitizeQuestions([
      null,
      { id: "bad-id", type: "yes_no", prompt: "x" },
      { id: "empty_opt", type: "pick_one", prompt: "x", options: { only: "one" } },
      { id: "single_lvl", type: "rate", prompt: "x", levels: ["only"] },
      { id: "ok1", type: "yes_no", prompt: "Valid rule" },
      { id: "ok1", type: "yes_no", prompt: "Duplicate id" },
    ]);
    assert.equal(out.length, 1);
    assert.equal(out[0].id, "ok1");
  });

  it("parseGeminiDecisionResponse normalizes probabilities, margins, and tokens", () => {
    const qs: DecisionQuestion[] = [
      { id: "urgent", type: "yes_no", prompt: "Blocked" },
      { id: "team", type: "pick_one", prompt: "Team", options: { billing: "pay", tech: "bug" } },
      { id: "mood", type: "rate", prompt: "Mood", levels: ["calm", "upset", "furious"] },
    ];
    const { answers, tokens } = parseGeminiDecisionResponse(
      {
        results: {
          urgent: { noul: 0.92 },
          team: { choice: "billing", probabilities: { billing: 0.56, tech: 0.44 } },
          mood: { score: 1.4 },
        },
        usage: { input_tokens: 180 },
      },
      qs
    );
    assert.equal(tokens, 180);
    assert.equal(answers.urgent.type, "yes_no");
    assert.equal(answers.urgent.value, true);
    assert.equal(answers.team.type, "pick_one");
    assert.equal(answers.team.margin, 0.12);
    assert.equal(answers.mood.type, "rate");
    assert.equal(answers.mood.level, 1);
  });

  it("evaluateGate checks alarmLine, minConfidence, then minMargin", () => {
    const alarmAns = {
      urgent: { type: "yes_no" as const, value: false, probability: 0.35, confidence: 0.65 },
    };
    const g1 = evaluateGate(alarmAns, 0.5, 0.1, 0.3);
    assert.equal(g1.outcome, "HUMAN_REVIEW");
    assert.equal(g1.triggeredBy, "urgent");

    const marginAns = {
      team: {
        type: "pick_one" as const,
        value: "billing",
        confidence: 0.54,
        probabilities: { billing: 0.54, tech: 0.46 },
        runnerUp: "tech",
        margin: 0.08,
      },
    };
    const g2 = evaluateGate(marginAns, 0.5, 0.2);
    assert.equal(g2.outcome, "FLAG_MARGIN");
    assert.equal(g2.triggeredBy, "team");

    const okAns = {
      urgent: { type: "yes_no" as const, value: true, probability: 0.95, confidence: 0.95 },
    };
    const g3 = evaluateGate(okAns, 0.85, 0.15);
    assert.equal(g3.outcome, "AUTO_DECIDE");
  });
});
