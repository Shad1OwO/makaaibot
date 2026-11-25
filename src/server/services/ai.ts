import { config } from "../config.js";
import {
  clip,
  burnedOnReasoningMessage,
  MAX_CHARS_DEFAULT,
  preview,
  type AiAttempt,
  type AiAttemptDetail,
  type ChatRequest,
} from "./ai-util.js";

/**
 * AI provider layer.
 *
 * /summarize and /draw both ask a model for text. Two wire formats are supported:
 *
 *  - openai : any OpenAI-compatible POST /chat/completions endpoint (the default)
 *  - gemini : Google's native POST /models/<model>:generateContent
 *
 * Everything after the request - clipping, retries, the reasoning-budget recovery and the
 * diagnostics printed on failure - is shared, so the two paths behave identically.
 */

export type { AiAttempt, AiAttemptDetail, ChatRequest } from "./ai-util.js";

const RETRY_DELAY_MS = 600;
const MAX_OUTPUT_TOKENS = 32_000;

export function aiAvailable(): boolean {
  return config.summary.aiEnabled;
}

/** Which provider is configured right now, for logs and the panel. */
export function aiProviderLabel(): { provider: "openai" | "gemini"; model: string; baseUrl: string } {
  const settings = config.summary;
  return { provider: settings.provider, model: settings.model, baseUrl: settings.baseUrl };
}

/* ------------------------------------------------------------- openai wire */

interface OpenAiChoiceMessage {
  content?: string | null;
  reasoning_content?: string | null;
}

interface OpenAiResponse {
  choices?: { message?: OpenAiChoiceMessage; finish_reason?: string }[];
  usage?: { completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } };
  error?: { message?: string; code?: string | number };
}

function openAiBody(request: ChatRequest, maxTokens: number): Record<string, unknown> {
  const settings = config.summary;
  const body: Record<string, unknown> = {
    model: settings.model,
    temperature: request.temperature ?? 0.3,
    max_tokens: maxTokens,
    messages: [
      { role: "system", content: request.system },
      { role: "user", content: request.user },
    ],
  };
  // Providers differ: some honour reasoning_effort, others ignore it. Send it only when asked,
  // so a provider that rejects unknown fields is never surprised.
  if (settings.reasoningEffort) body.reasoning_effort = settings.reasoningEffort;
  return body;
}

function readOpenAi(
  payload: OpenAiResponse,
  status: number,
  rawText: string,
  request: ChatRequest,
): AiAttempt {
  const choice = payload.choices?.[0];
  const text = (choice?.message?.content ?? "").trim();
  const usage = payload.usage;
  const reasoningTokens = usage?.completion_tokens_details?.reasoning_tokens ?? 0;
  const completionTokens = usage?.completion_tokens ?? 0;
  const detail: AiAttemptDetail = {
    status,
    finishReason: choice?.finish_reason ?? null,
    completionTokens,
    reasoningTokens,
    bodyPreview: preview(rawText),
  };

  if (text) {
    return { text: clip(text, request.maxChars ?? MAX_CHARS_DEFAULT), error: null, detail };
  }
  // Reasoning models can spend the entire output budget thinking and return no content.
  if (completionTokens > 0 && reasoningTokens >= completionTokens - 5) {
    return { text: null, error: burnedOnReasoningMessage(completionTokens), detail };
  }
  return {
    text: null,
    error: "Provider returned an empty completion (finish_reason: " + (choice?.finish_reason ?? "none") + ")",
    detail,
  };
}

/* ------------------------------------------------------------- gemini wire */

interface GeminiPart {
  text?: string;
  /** Set on a thinking part; it must never be shown to the user. */
  thought?: boolean;
}

interface GeminiCandidate {
  content?: { parts?: GeminiPart[]; role?: string };
  finishReason?: string;
}

interface GeminiResponse {
  candidates?: GeminiCandidate[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; totalTokenCount?: number };
  promptFeedback?: { blockReason?: string; blockReasonMessage?: string };
  error?: { message?: string; status?: string; code?: number | string };
}

/**
 * Gemini rejects unknown fields, so the body is assembled only from what it understands.
 *
 * `relaxThinking` is set on a second attempt: the first produced no answer because thinking was
 * capped away, so the retry lets the model think instead of repeating the same condition.
 */
function geminiBody(request: ChatRequest, maxTokens: number, relaxThinking: boolean): Record<string, unknown> {
  const settings = config.summary;
  const generationConfig: Record<string, unknown> = { maxOutputTokens: maxTokens };
  if (request.temperature !== undefined) generationConfig.temperature = request.temperature;

  // Gemini bills thinking against maxOutputTokens, and 2.5 Flash thinks dynamically by default -
  // which is the same "answer starved by reasoning" trap that broke /summarize on other models.
  // Gemini 3 uses thinkingLevel, the 2.5 family uses thinkingBudget; the two are not
  // interchangeable, and 2.5 Pro rejects a zero budget outright.
  const model = settings.model.toLowerCase();
  const thinkingConfig: Record<string, unknown> = {};
  if (relaxThinking) {
    // The first attempt produced no answer because thinking was capped away; let it think.
    if (/^gemini-3/.test(model)) thinkingConfig.thinkingLevel = "HIGH";
    else if (!model.includes("pro") && !model.includes("lite")) thinkingConfig.thinkingBudget = -1;
  } else if (/^gemini-3/.test(model)) {
    // "minimal" is only valid on Flash; "low" is the safe floor for every Gemini 3 model.
    const level = settings.reasoningEffort === "minimal" ? "low" : settings.reasoningEffort;
    if (level) thinkingConfig.thinkingLevel = level.toUpperCase();
  } else if (settings.thinkingBudget > 0) {
    thinkingConfig.thinkingBudget = settings.thinkingBudget;
  } else if (model.includes("flash")) {
    // Explicitly off, so the visible answer always has the whole budget on 2.5 Flash.
    thinkingConfig.thinkingBudget = 0;
  }
  if (Object.keys(thinkingConfig).length > 0) generationConfig.thinkingConfig = thinkingConfig;

  return {
    systemInstruction: { role: "system", parts: [{ text: request.system }] },
    contents: [{ role: "user", parts: [{ text: request.user }] }],
    generationConfig,
  };
}

function readGemini(payload: GeminiResponse, status: number, rawText: string, request: ChatRequest): AiAttempt {
  const candidate = payload.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  // Thinking parts are separate from the answer and must be dropped here, not trusted to be last.
  const text = parts
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("")
    .trim();

  const usage = payload.usageMetadata;
  // Gemini keeps the answer and the thinking in separate counters; both come out of maxOutputTokens.
  const completionTokens = usage?.candidatesTokenCount ?? 0;
  const reasoningTokens = usage?.thoughtsTokenCount ?? 0;
  const blocked = payload.promptFeedback?.blockReason;
  const detail: AiAttemptDetail = {
    status,
    finishReason: candidate?.finishReason ?? null,
    completionTokens,
    reasoningTokens,
    bodyPreview: preview(rawText),
  };

  if (text) {
    return { text: clip(text, request.maxChars ?? MAX_CHARS_DEFAULT), error: null, detail };
  }
  if (blocked) {
    return {
      text: null,
      error: "Gemini blocked this prompt (" + blocked + ": " + (payload.promptFeedback?.blockReasonMessage ?? "no reason given") + ")",
      detail,
    };
  }
  // Gemini reports thinking separately from the answer, so "burned the budget" means the thought
  // count consumed it and nothing was left for candidates - the same trap as OpenAI models, and
  // the retry-with-double-budget recovery must fire for it too.
  if (reasoningTokens > 0) {
    return { text: null, error: burnedOnReasoningMessage(completionTokens + reasoningTokens), detail };
  }
  return {
    text: null,
    error: "Gemini returned an empty completion (finishReason: " + (candidate?.finishReason ?? "none") + ")",
    detail,
  };
}

/* --------------------------------------------------------------- transport */

interface WireRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
  /** Turns a successful payload into an AiAttempt. */
  read: (payload: unknown, status: number, rawText: string, request: ChatRequest) => AiAttempt;
  /** Extracts a provider error message for a non-2xx response. */
  providerError: (payload: unknown, rawText: string) => string;
}

function wireFor(
  provider: "openai" | "gemini",
  request: ChatRequest,
  maxTokens: number,
  relaxThinking: boolean,
): WireRequest {
  const settings = config.summary;
  if (provider === "gemini") {
    // Gemini is one URL per model and an API key header; key-in-query leaks into logs.
    return {
      url: settings.baseUrl + "/models/" + encodeURIComponent(settings.model) + ":generateContent",
      headers: { "content-type": "application/json", "x-goog-api-key": settings.apiKey },
      body: geminiBody(request, maxTokens, relaxThinking),
      read: (payload, status, rawText) => readGemini(payload as GeminiResponse, status, rawText, request),
      providerError: (payload, rawText) => {
        const error = (payload as GeminiResponse | null)?.error;
        return String(error?.message ?? preview(rawText, 200));
      },
    };
  }
  return {
    url: settings.baseUrl + "/chat/completions",
    headers: { "content-type": "application/json", authorization: "Bearer " + settings.apiKey },
    body: openAiBody(request, maxTokens),
    read: (payload, status, rawText) => readOpenAi(payload as OpenAiResponse, status, rawText, request),
    providerError: (payload, rawText) => {
      const error = (payload as OpenAiResponse | null)?.error;
      return String(error?.message ?? preview(rawText, 200));
    },
  };
}

/** One request, no retries. Every failure is described well enough to be logged and shown. */
export async function chatCompletion(request: ChatRequest, relaxThinking = false): Promise<AiAttempt> {
  const settings = config.summary;
  if (!settings.aiEnabled) {
    return {
      text: null,
      error:
        settings.provider === "gemini"
          ? "No GEMINI_API_KEY configured"
          : "No SUMMARY_API_KEY configured",
    };
  }

  const wire = wireFor(settings.provider, request, request.maxTokens, relaxThinking);
  const budget = settings.requestTimeoutMs;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), budget);
  try {
    const response = await fetch(wire.url, {
      method: "POST",
      headers: wire.headers,
      body: JSON.stringify(wire.body),
      signal: controller.signal,
    });

    // Read the body once, even on error, so the real provider message can be logged.
    const rawText = await response.text();
    let payload: unknown = null;
    try {
      payload = rawText ? JSON.parse(rawText) : null;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const providerMessage = wire.providerError(payload, rawText);
      return {
        text: null,
        error: "HTTP " + response.status + ": " + String(providerMessage).slice(0, 200),
        detail: { status: response.status, bodyPreview: preview(rawText) },
      };
    }

    if (!payload) {
      return {
        text: null,
        error: "Provider returned non-JSON: " + preview(rawText, 120),
        detail: { status: response.status, bodyPreview: preview(rawText) },
      };
    }

    return wire.read(payload, response.status, rawText, request);
  } catch (error) {
    const message = error instanceof Error ? error.message : "request failed";
    return {
      text: null,
      error:
        message === "This operation was aborted"
          ? "Provider timed out after " + Math.round(budget / 1000) + "s"
          : message.slice(0, 200),
      detail: { bodyPreview: "request threw before a response was received" },
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Retry policy: transient transport errors get one more try, and a reasoning model that burned
 * its whole budget gets one retry with double the tokens - that is a budget problem, not a failure.
 *
 * `label` only changes the console prefix, so a log line still says which command hit the wall.
 */
export async function askModel(request: ChatRequest, label = "ai"): Promise<AiAttempt> {
  const settings = config.summary;
  if (!settings.aiEnabled) {
    return {
      text: null,
      error: settings.provider === "gemini" ? "No GEMINI_API_KEY configured" : "No SUMMARY_API_KEY configured",
    };
  }

  const first = await chatCompletion(request);
  if (first.text) return first;

  const burnedOnReasoning = /output tokens on reasoning/i.test(first.error ?? "");
  if (burnedOnReasoning) {
    const biggerBudget = Math.min(MAX_OUTPUT_TOKENS, request.maxTokens * 2);
    console.warn(
      "[" + label + "] " + first.error + " - retrying with max_tokens=" + biggerBudget +
        " (thinking " + settings.thinkingBudget + " + answer " + settings.answerTokens + ")",
    );
    const retry = await chatCompletion({ ...request, maxTokens: biggerBudget }, settings.provider === "gemini");
    if (retry.text) return retry;
    return {
      ...retry,
      error:
        (retry.error ?? "retry failed") +
        " (after raising max_tokens to " + biggerBudget + "; set SUMMARY_THINKING_BUDGET / SUMMARY_ANSWER_TOKENS or settings.json)",
    };
  }

  if (isRetryable(first.error)) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return chatCompletion(request);
  }
  return first;
}

function isRetryable(error: string | null): boolean {
  if (!error) return false;
  // A timeout has already spent the whole request budget; retrying doubles the wait for the
  // person in Discord and usually meets the same slow backend again.
  if (/timed out/i.test(error)) return false;
  return /fetch failed|ECONNRESET|502|503|504|429/i.test(error);
}

/** Kept for compatibility with the previous module shape. */
export { clip };
