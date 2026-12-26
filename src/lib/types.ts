export type QuestionType = "yes_no" | "pick_one" | "rate";

export interface YesNoQuestion {
  id: string;
  type: "yes_no";
  prompt: string;
  positiveHints?: string[];
  negativeHints?: string[];
}

export interface PickOneQuestion {
  id: string;
  type: "pick_one";
  prompt: string;
  options: Record<string, string>;
}

export interface RateQuestion {
  id: string;
  type: "rate";
  prompt: string;
  levels: string[];
}

export type DecisionQuestion = YesNoQuestion | PickOneQuestion | RateQuestion;

export interface YesNoAnswer {
  type: "yes_no";
  value: boolean;
  probability: number;
  confidence: number;
}

export interface ChoiceAnswer {
  type: "pick_one";
  value: string;
  confidence: number;
  probabilities: Record<string, number>;
  runnerUp: string;
  margin: number;
}

export interface ScoreAnswer {
  type: "rate";
  value: number;
  level: number;
  label: string;
  top: number;
  share: number;
  probabilities: Record<string, number>;
}

export type DecisionAnswer = YesNoAnswer | ChoiceAnswer | ScoreAnswer;

export type GateStatus = "AUTO_DECIDE" | "FLAG_MARGIN" | "HUMAN_REVIEW";

export interface DecisionRequest {
  flowId: string;
  inputText: string;
  questions: DecisionQuestion[];
  gateConfig?: {
    minConfidence: number;
    minMargin: number;
    alarmLine?: number;
  };
}

export interface DecisionAuditEntry {
  id: string;
  timestamp: string;
  flowId: string;
  model: string;
  endpoint: string;
  latencyMs: number;
  tokens: number;
  outputTokens: number;
  outcome: GateStatus;
  reason: string;
  needsHuman: boolean;
  minConfidenceSeen: number;
  minMarginSeen: number | null;
  answers: Record<string, DecisionAnswer>;
  inputPreview: string;
  requestPayload: Record<string, unknown>;
  rawResponse: Record<string, unknown>;
}

export interface UseCasePreset {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  sampleInputs: { label: string; text: string }[];
  questions: DecisionQuestion[];
  defaultGate: { minConfidence: number; minMargin: number };
}
