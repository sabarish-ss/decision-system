import { UseCasePreset } from "./types";

export const USE_CASE_PRESETS: UseCasePreset[] = [
  {
    id: "support_tickets",
    title: "Support Ticket Orchestrator",
    subtitle: "Route tickets, detect urgency, and score customer mood in one pass.",
    category: "Operations",
    defaultGate: { minConfidence: 0.72, minMargin: 0.18 },
    sampleInputs: [
      {
        label: "Double charge refund",
        text: "Hi, I was charged twice on my Visa card for invoice #4821 yesterday. Please issue a refund for the duplicate charge right away. I am annoyed this happened twice this year.",
      },
      {
        label: "Production outage",
        text: "URGENT: Our entire team is locked out with HTTP 502 errors after the latest SSO login update. We cannot use the product right now and customers are waiting!",
      },
      {
        label: "Ambiguous inquiry",
        text: "Hello, I had a quick question about my plan and also noticed the dashboard chart looked slightly slow this morning. Can someone take a look?",
      },
    ],
    questions: [
      {
        id: "team",
        type: "pick_one",
        prompt: "Which team should own this ticket?",
        options: {
          billing: "charges, refunds, invoices, payment, visa, card, duplicate, subscription, plan",
          technical: "error, bug, login, outage, sso, http, crash, broken, slow, api, 502, locked",
          account: "password, access, permissions, seat, profile, email change, admin, settings",
          sales: "upgrade, enterprise, pricing, quote, discount, demo, annual contract",
        },
      },
      {
        id: "urgent",
        type: "yes_no",
        prompt: "The customer cannot use the product right now (blocking outage).",
        positiveHints: ["urgent", "cannot use", "outage", "locked out", "down", "broken", "502", "blocked", "crash", "emergency"],
        negativeHints: ["question", "later", "minor", "curious", "feedback", "feature"],
      },
      {
        id: "refund_requested",
        type: "yes_no",
        prompt: "The customer explicitly asks for a refund or credit.",
        positiveHints: ["refund", "chargeback", "credit", "money back", "charged twice", "duplicate charge", "reimburse"],
        negativeHints: ["upgrade", "discount", "pricing", "demo"],
      },
      {
        id: "mood",
        type: "rate",
        prompt: "Rate the customer's frustration level.",
        levels: ["calm", "annoyed", "upset", "furious"],
      },
    ],
  },
  {
    id: "moderation",
    title: "Community Content Moderation",
    subtitle: "Multi-policy safety scan with calibrated human-escalation gates.",
    category: "Trust & Safety",
    defaultGate: { minConfidence: 0.78, minMargin: 0.2 },
    sampleInputs: [
      {
        label: "Helpful tutorial comment",
        text: "Thanks for sharing this SQL optimization guide! Switching from a correlated subquery to a window function cut our query time from 4.2s down to 180ms.",
      },
      {
        label: "Crypto spam link",
        text: "GUARANTEED 10x returns overnight! Click my free telegram link now for instant crypto signals and double your money before midnight. Limited spots!",
      },
      {
        label: "Harassment / abuse",
        text: "You are completely stupid and worthless. Shut up and leave this community before everyone reports you, idiot.",
      },
    ],
    questions: [
      {
        id: "category",
        type: "pick_one",
        prompt: "Primary moderation classification.",
        options: {
          safe: "helpful, thanks, guide, question, tutorial, code, review, feedback, learning",
          spam: "guaranteed, click link, telegram, crypto, double money, limited spots, promo, free cash, airdrop",
          harassment: "stupid, idiot, worthless, shut up, hate, attack, kill, loser, toxic, abuse",
          misinformation: "fake, hoax, conspiracy, secret cure, banned truth, government lie",
        },
      },
      {
        id: "contains_spam",
        type: "yes_no",
        prompt: "Promotional spam, scam link, or unsolicited solicitation.",
        positiveHints: ["guaranteed", "crypto", "telegram", "click", "double your money", "limited spots", "free cash", "promo", "buy now"],
        negativeHints: ["thanks", "tutorial", "guide", "sql", "window function"],
      },
      {
        id: "toxicity",
        type: "rate",
        prompt: "Rate toxicity severity.",
        levels: ["constructive", "mild", "hostile", "severe abuse"],
      },
    ],
  },
  {
    id: "paper_screening",
    title: "Research Paper Screening",
    subtitle: "Screen abstracts for empirical rigor, domain fit, and review priority.",
    category: "Research",
    defaultGate: { minConfidence: 0.7, minMargin: 0.15 },
    sampleInputs: [
      {
        label: "Strong empirical ML paper",
        text: "We evaluate a quantized 3B transformer model on 4 benchmark datasets against frontier baselines. Using calibrated temperature scaling and 5-fold cross-validation, latency drops by 68% while maintaining 96.4% F1 score.",
      },
      {
        label: "Opinion / essay piece",
        text: "In this commentary, we reflect on the philosophical implications of artificial intelligence in modern society and propose three ethical principles for future policymakers to consider.",
      },
    ],
    questions: [
      {
        id: "paper_type",
        type: "pick_one",
        prompt: "Classify the paper methodology.",
        options: {
          empirical: "benchmark, dataset, cross-validation, f1, accuracy, latency, ablation, experiment, evaluate",
          survey: "literature review, taxonomy, meta-analysis, systematic review, overview, survey",
          opinion: "commentary, philosophical, essay, perspective, policy, ethical principles, reflect",
          system_design: "architecture, pipeline, deployment, production, scalability, kubernetes, throughput",
        },
      },
      {
        id: "has_metrics",
        type: "yes_no",
        prompt: "Includes quantitative evaluation metrics or benchmark results.",
        positiveHints: ["benchmark", "f1", "accuracy", "latency", "%", "dataset", "cross-validation", "baseline", "score"],
        negativeHints: ["commentary", "philosophical", "reflect", "essay"],
      },
      {
        id: "relevance",
        type: "rate",
        prompt: "Priority for full-text human reading.",
        levels: ["skip", "low", "medium", "must read"],
      },
    ],
  },
  {
    id: "ai_router",
    title: "AI Assistant Router",
    subtitle: "Route prompts to the cheapest capable model tier before calling an LLM.",
    category: "AI Ops",
    defaultGate: { minConfidence: 0.72, minMargin: 0.16 },
    sampleInputs: [
      {
        label: "Simple greeting / FAQ",
        text: "What are your business hours and where can I download my monthly PDF receipt?",
      },
      {
        label: "Complex system architecture",
        text: "Design a distributed idempotent event-driven pipeline in Python and Postgres with pgvector hybrid search, exponential backoff retries, circuit breakers, and zero-downtime migrations.",
      },
    ],
    questions: [
      {
        id: "model_tier",
        type: "pick_one",
        prompt: "Which model tier should handle this prompt?",
        options: {
          fast_small: "hours, receipt, hello, thanks, status, format, summary, translate, simple, faq",
          standard: "explain, compare, draft, email, sql query, unit test, debug, refactor",
          reasoning_pro: "distributed, architecture, idempotent, zero-downtime, circuit breaker, trade-off, proof, multi-step",
        },
      },
      {
        id: "needs_tools",
        type: "yes_no",
        prompt: "Requires live database/API lookup or code execution.",
        positiveHints: ["download", "receipt", "status", "query", "lookup", "latest", "my account", "database", "api"],
        negativeHints: ["explain", "define", "philosophy", "poem"],
      },
      {
        id: "complexity",
        type: "rate",
        prompt: "Prompt reasoning complexity.",
        levels: ["trivial", "routine", "advanced", "frontier"],
      },
    ],
  },
  {
    id: "expense_approval",
    title: "Expense Receipt Approval",
    subtitle: "Auto-approve compliant claims and flag policy exceptions for finance.",
    category: "Finance",
    defaultGate: { minConfidence: 0.75, minMargin: 0.18 },
    sampleInputs: [
      {
        label: "Compliant taxi receipt",
        text: "Airport taxi receipt from Kempegowda International Airport to client office, ₹1,420 INR, GST invoice attached, business trip project code PRJ-204.",
      },
      {
        label: "Missing receipt / alcohol",
        text: "Team dinner bar tab with cocktails and champagne, ₹18,500 INR. No itemized receipt attached, forgot to save the bill.",
      },
    ],
    questions: [
      {
        id: "category",
        type: "pick_one",
        prompt: "Expense category.",
        options: {
          travel: "taxi, uber, flight, airport, train, hotel, mileage, fuel, cab",
          meals: "dinner, lunch, breakfast, coffee, restaurant, bar, cocktails, meal, food",
          software: "saas, license, subscription, cloud, aws, domain, github, api",
          equipment: "laptop, monitor, keyboard, mouse, headset, chair, hardware",
        },
      },
      {
        id: "policy_compliant",
        type: "yes_no",
        prompt: "Appears compliant with standard receipt and policy rules.",
        positiveHints: ["invoice", "attached", "gst", "receipt", "project code", "business trip", "itemized"],
        negativeHints: ["no itemized", "missing", "forgot", "cocktails", "champagne", "bar tab", "alcohol"],
      },
      {
        id: "audit_risk",
        type: "rate",
        prompt: "Audit / exception risk level.",
        levels: ["none", "low", "moderate", "high"],
      },
    ],
  },
  {
    id: "review_insights",
    title: "Product Review Insight Mining",
    subtitle: "Extract sentiment, churn risk, and feature signals at scale.",
    category: "Product",
    defaultGate: { minConfidence: 0.7, minMargin: 0.15 },
    sampleInputs: [
      {
        label: "Churn risk review",
        text: "The UI looks great, but the mobile app crashes every time I export a CSV. Unless this bug is fixed this week, we are canceling our annual subscription and switching to a competitor.",
      },
      {
        label: "Power user praise",
        text: "Love the new keyboard shortcuts and instant search! Saved our ops team at least 4 hours every week. Would be amazing to add dark mode PDF export too.",
      },
    ],
    questions: [
      {
        id: "topic",
        type: "pick_one",
        prompt: "Primary feedback theme.",
        options: {
          reliability: "crash, bug, error, freeze, slow, export, broken, lag, failed",
          ux_design: "ui, dark mode, shortcuts, search, layout, intuitive, clean, design",
          pricing: "expensive, price, subscription, worth, annual, plan, billing, cost",
          feature_request: "would be amazing, wish, please add, roadmap, support for, missing feature",
        },
      },
      {
        id: "churn_risk",
        type: "yes_no",
        prompt: "Signals intent to cancel or switch to a competitor.",
        positiveHints: ["cancel", "canceling", "switching", "competitor", "leaving", "unsubscribe", "stop using"],
        negativeHints: ["love", "saved", "great", "amazing", "recommend"],
      },
      {
        id: "sentiment",
        type: "rate",
        prompt: "Overall product sentiment.",
        levels: ["very negative", "negative", "neutral", "positive"],
      },
    ],
  },
];
