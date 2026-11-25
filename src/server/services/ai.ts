import { config } from "../config.js";

/**
 * Shared OpenAI-compatible chat plumbing.
 *
 * /summarize and /draw both talk to the same provider, so timeouts, retries, the
 * reasoning-budget recovery and the diagnostics printed on failure live here once.
 */

export interface AiAttemptDetail {
  status?: number;
  finishReason?: string | null;
  completionTokens?: number;
  reasoningTokens?: number;
  bodyPreview?: string;
}

/** Detailed outcome of one provider call. */
export interface AiAttempt {
  text: string | null;
  error: string | null;
  /** Diagnostic fields echoed to the console so a failure can be understood. */
  detail?: AiAttemptDetail;
}

export interface ChatRequest {
  system: string;
  user: string;
  /** Total output budget handed to the provider (hidden thinking + visible answer). */
  maxTokens: number;
  temperature?: number;
  /** Hard cap on the returned text, so one wall of text cannot overflow a Discord embed. */
  maxChars?: number;
}

interface ChoiceMessage {
  content?: string | null;
  reasoning_content?: string | null;
}

interface ChatCompletionResponse {
  choices?: { message?: ChoiceMessage; finish_reason?: string }[];
  usage?: { completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } };
  error?: { message?: string; code?: string | number };
}

const RETRY_DELAY_MS = 600;
const MAX_CHARS_DEFAULT = 1200;
const MAX_OUTPUT_TOKENS = 32_000;

export function aiAvailable(): boolean {
  return config.summary.aiEnabled;
}

/**
 * Trim over-long model text without cutting a word in half.
 *
 * Thai is written without spaces between words, so a sentence end or a space is preferred when
 * one is reasonably close to the limit; only then does it fall back to a hard cut.
 */
export function clip(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const room = limit - 3;
  if (room <= 0) return text.slice(0, limit);
  const window = text.slice(0, room);
  // Sentence ends first (Thai uses spaces to separate clauses as often as full stops).
  const sentence = Math.max(
    window.lastIndexOf("\n"),
    window.lastIndexOf("  "),
    window.lastIndexOf(". "),
    window.lastIndexOf("! "),
    window.lastIndexOf("? "),
  );
  const space = window.lastIndexOf(" ");
  const at = sentence > room * 0.5 ? sentence + 1 : space > room * 0.6 ? space : room;
  return window.slice(0, at).trimEnd() + "...";
}

function preview(raw: string, limit = 400): string {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  return collapsed.length > limit ? collapsed.slice(0, limit) + "..." : collapsed;
}

/** One request, no retries. Every failure is described well enough to be logged and shown. */
export async function chatCompletion(request: ChatRequest): Promise<AiAttempt> {
  const settings = config.summary;

  const body: Record<string, unknown> = {
    model: settings.model,
    temperature: request.temperature ?? 0.3,
    max_tokens: request.maxTokens,
    messages: [
      { role: "system", content: request.system },
      { role: "user", content: request.user },
    ],
  };
  // Providers differ: some honour reasoning_effort, others ignore it. Send it only when asked,
  // so a provider that rejects unknown fields is never surprised.
  if (settings.reasoningEffort) body.reasoning_effort = settings.reasoningEffort;

  const budget = settings.requestTimeoutMs;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), budget);
  try {
    const response = await fetch(settings.baseUrl + "/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + settings.apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    // Read the body once, even on error, so the real provider message can be logged.
    const rawText = await response.text();
    let payload: ChatCompletionResponse | null = null;
    try {
      payload = rawText ? (JSON.parse(rawText) as ChatCompletionResponse) : null;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const providerMessage = payload?.error?.message ?? preview(rawText, 200);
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

    const choice = payload.choices?.[0];
    const text = (choice?.message?.content ?? "").trim();
    const usage = payload.usage;
    const reasoningTokens = usage?.completion_tokens_details?.reasoning_tokens ?? 0;
    const completionTokens = usage?.completion_tokens ?? 0;
    const detail: AiAttemptDetail = {
      status: response.status,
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
      return {
        text: null,
        error:
          "Model used all " + completionTokens + " output tokens on reasoning and produced no answer (max_tokens too small for this model)",
        detail,
      };
    }
    return {
      text: null,
      error: "Provider returned an empty completion (finish_reason: " + (choice?.finish_reason ?? "none") + ")",
      detail,
    };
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
  if (!settings.aiEnabled) return { text: null, error: "No SUMMARY_API_KEY configured" };

  const first = await chatCompletion(request);
  if (first.text) return first;

  const burnedOnReasoning = /output tokens on reasoning/i.test(first.error ?? "");
  if (burnedOnReasoning) {
    const biggerBudget = Math.min(MAX_OUTPUT_TOKENS, request.maxTokens * 2);
    console.warn(
      "[" + label + "] " + first.error + " - retrying with max_tokens=" + biggerBudget +
        " (thinking " + settings.thinkingBudget + " + answer " + settings.answerTokens + ")",
    );
    const retry = await chatCompletion({ ...request, maxTokens: biggerBudget });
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
