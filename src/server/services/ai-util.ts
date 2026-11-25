/**
 * Shared shapes for the AI provider layer.
 *
 * /summarize and /draw both ask a model for text; only the wire format differs between an
 * OpenAI-compatible endpoint and Gemini's native API. Everything that is provider-independent
 * lives here so both paths produce identical failure information.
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

export const MAX_CHARS_DEFAULT = 1200;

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

/** Collapse a raw response body into one loggable line. */
export function preview(raw: string, limit = 400): string {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  return collapsed.length > limit ? collapsed.slice(0, limit) + "..." : collapsed;
}

/** The provider wrote an answer, but spent everything on hidden reasoning. */
export function burnedOnReasoningMessage(totalTokens: number): string {
  return (
    "Model used all " +
    totalTokens +
    " output tokens on reasoning and produced no answer (max_tokens too small for this model)"
  );
}
