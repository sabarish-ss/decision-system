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
  evidence: string[];
}

export interface ChoiceAnswer {
  type: "pick_one";
  value: string;
  confidence: number;
  probabilities: Record<string, number>;
  runnerUp: string;
  margin: number;
  evidence: Record<string, string[]>;
}

export interface ScoreAnswer {
  type: "rate";
  value: number;
  level: number;
  label: string;
  top: number;
  share: number;
  probabilities: Record<string, number>;
  evidence: string[];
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
  };
}

export interface DecisionAuditEntry {
  id: string;
  timestamp: string;
  flowId: string;
  engine: "hf-bart-large-mnli" | "calibrated-local-v1";
  latencyMs: number;
  outcome: GateStatus;
  reason: string;
  needsHuman: boolean;
  minConfidenceSeen: number;
  minMarginSeen: number | null;
  answers: Record<string, DecisionAnswer>;
  inputPreview: string;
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
