import { EmbedBuilder, type Message, type TextBasedChannel } from "discord.js";
import { config } from "../config.js";

export interface SummaryMessage {
  author: string;
  content: string;
  createdAt: string;
  attachments: number;
  isBot: boolean;
}

export interface SummaryResult {
  /** Short human-readable digest. */
  summary: string;
  /** How the summary was produced. */
  engine: "ai" | "local";
  messageCount: number;
  participantCount: number;
  /** Channel span covered, for the embed footer. */
  from: string | null;
  to: string | null;
  /** Topics/keywords pulled out by the local engine. */
  highlights: string[];
  truncated: boolean;
  /** Set when the AI provider was configured but failed. */
  aiError?: string | null;
  /** Why the offline engine answered, when it did. */
  localBecause?: "ai_failed" | "no_api_key";
}

export const SUMMARY_LIMITS = {
  min: 2,
  max: config.summary.maxMessages,
};

/** Discord command option limits this; keep the parser tolerant of "20" and " 20 ". */
export function parseMessageCount(raw: number): number {
  if (!Number.isFinite(raw)) return 20;
  return Math.min(SUMMARY_LIMITS.max, Math.max(SUMMARY_LIMITS.min, Math.round(raw)));
}

export function toSummaryMessage(message: Message): SummaryMessage | null {
  const content = message.cleanContent?.trim() ?? "";
  if (!content && message.attachments.size === 0 && message.embeds.length === 0) return null;
  return {
    author: message.author.globalName ?? message.author.username,
    content: content || "[attachment]",
    createdAt: message.createdAt.toISOString(),
    attachments: message.attachments.size,
    isBot: message.author.bot,
  };
}

/** Fetch the N most recent messages before `beforeId`, oldest first. */
export async function collectMessages(
  channel: TextBasedChannel,
  beforeId: string,
  count: number,
): Promise<{ messages: SummaryMessage[]; reachedStart: boolean }> {
  const items: SummaryMessage[] = [];
  let before = beforeId;
  let reachedStart = false;
  // Discord returns 100 per request; walk backwards until we have enough or hit the channel start.
  while (items.length < count) {
    const batch = await channel.messages.fetch({ limit: Math.min(100, count - items.length), before });
    if (batch.size === 0) {
      reachedStart = true;
      break;
    }
    for (const fetched of batch.values()) {
      const mapped = toSummaryMessage(fetched);
      if (mapped) items.push(mapped);
    }
    before = batch.last()!.id;
    if (batch.size < Math.min(100, count - items.length + batch.size)) {
      reachedStart = true;
      break;
    }
  }
  items.reverse();
  items.length = Math.min(items.length, count);
  return { messages: items, reachedStart };
}

/* ------------------------------------------------------- local summarizer */

const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "you", "your", "with", "have", "has", "was", "were", "are", "but", "not",
  "can", "could", "would", "should", "will", "just", "from", "they", "them", "then", "than", "there", "their",
  "what", "when", "where", "which", "who", "how", "why", "all", "any", "our", "out", "one", "two", "get", "got",
  "like", "its", "it", "is", "be", "been", "am", "do", "does", "did", "so", "if", "or", "of", "to", "in", "on",
  "at", "by", "as", "an", "a", "i", "we", "he", "she", "me", "my", "no", "yes", "yeah", "ok", "okay", "lol",
]);

const NOISE = new Set(["https", "http", "www", "com", "discord", "youtube", "youtu", "embed", "attachment"]);

function keywords(messages: SummaryMessage[], limit = 8): string[] {
  const counts = new Map<string, number>();
  for (const message of messages) {
    // Strip URLs first so links do not dominate the talking points.
    const cleaned = message.content.replace(/https?:\/\/\S+/gi, " ");
    for (const word of cleaned.toLowerCase().split(/[^a-z0-9_-]+/)) {
      if (word.length < 4 || STOPWORDS.has(word) || NOISE.has(word)) continue;
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word]) => word);
}

/** Sentence scoring by keyword density, used when no AI provider is configured. */
function pickSentences(messages: SummaryMessage[], keywordsFound: string[], limit = 5): string[] {
  const candidates: { text: string; score: number; index: number }[] = [];
  messages.forEach((message, index) => {
    const sentences = message.content.split(/(?<=[.!?])\s+|\n+/).map((value) => value.trim()).filter((value) => value.length > 3);
    for (const sentence of sentences) {
      const lower = sentence.toLowerCase();
      const hits = keywordsFound.filter((word) => lower.includes(word)).length;
      const score = hits * 2 + Math.min(3, sentence.length / 40) - (message.isBot ? 1 : 0);
      candidates.push({ text: sentence, score, index });
    }
  });
  const seen = new Set<string>();
  return candidates
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .filter((candidate) => {
      const key = candidate.text.toLowerCase().slice(0, 48);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit)
    .map((candidate) => candidate.text);
}

export function summarizeLocally(messages: SummaryMessage[], truncated: boolean): SummaryResult {
  const participants = new Map<string, number>();
  for (const message of messages) participants.set(message.author, (participants.get(message.author) ?? 0) + 1);
  const top = [...participants.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const words = messages.reduce((total, message) => total + message.content.split(/\s+/).filter(Boolean).length, 0);
  const found = keywords(messages);
  const sentences = pickSentences(messages, found);

  const lines: string[] = [];
  lines.push(
    messages.length + " messages from " + participants.size + " " + (participants.size === 1 ? "person" : "people") +
      " (~" + words + " words).",
  );
  if (found.length > 0) lines.push("Talking points: " + found.slice(0, 6).join(", ") + ".");
  if (top.length > 0) {
    lines.push("Most active: " + top.map(([author, count]) => author + " (" + count + ")").join(", ") + ".");
  }
  if (sentences.length > 0) {
    lines.push("", "Key lines:");
    for (const sentence of sentences.slice(0, 4)) {
      lines.push("> " + (sentence.length > 140 ? sentence.slice(0, 137) + "..." : sentence));
    }
  }
  if (truncated) lines.push("", "_Older messages exist beyond the requested window._");

  return {
    summary: lines.join("\n"),
    engine: "local",
    messageCount: messages.length,
    participantCount: participants.size,
    from: messages[0]?.createdAt ?? null,
    to: messages[messages.length - 1]?.createdAt ?? null,
    highlights: found,
    truncated,
  };
}

/* ------------------------------------------------------------ AI provider */

const SYSTEM_PROMPT = [
  "You are summarising a Discord server conversation for a member of staff.",
  "Read the whole exchange and describe what the PEOPLE were discussing: the topics, any decisions they reached,",
  "any questions left open, and any action someone promised to take.",
  "Write 3-6 short bullet points. Prefer concrete details (names, versions, numbers) over adjectives.",
  "Attribute something to a person only when it matters (who decided, who is doing the work).",
  "Ignore bot messages, link previews and embeds unless a human is discussing them.",
  "Never invent details, never greet the reader, never explain what you were asked to do.",
  "Write in the same language the members used in this conversation.",
  "Stay under 1100 characters.",
].join(" ");

export interface SummaryContext {
  channelName?: string;
  guildName?: string;
}

/** Character budget so one wall of text cannot crowd out the conversation. */
const TRANSCRIPT_LIMIT = 12_000;
const PER_MESSAGE_LIMIT = 600;

/**
 * Build the model input. Consecutive messages from the same author are merged so the model
 * sees one person talking instead of a flat list; bot chatter is dropped when humans spoke.
 */
export function buildTranscript(messages: SummaryMessage[]): { transcript: string; usedBotsOnly: boolean; omitted: number } {
  const humans = messages.filter((message) => !message.isBot);
  const usedBotsOnly = humans.length === 0;
  const source = usedBotsOnly ? messages : humans;

  const grouped: { author: string; lines: string[] }[] = [];
  for (const message of source) {
    const text =
      message.content.length > PER_MESSAGE_LIMIT ? message.content.slice(0, PER_MESSAGE_LIMIT) + "..." : message.content;
    const last = grouped[grouped.length - 1];
    if (last && last.author === message.author) last.lines.push(text);
    else grouped.push({ author: message.author, lines: [text] });
  }

  let blocks = grouped.map((group) =>
    group.lines.length === 1 ? group.author + ": " + group.lines[0] : group.author + ": " + group.lines.join(" "),
  );
  let omitted = 0;
  while (blocks.join("\n").length > TRANSCRIPT_LIMIT && blocks.length > 3) {
    blocks = blocks.slice(1);
    omitted += 1;
  }
  return { transcript: blocks.join("\n"), usedBotsOnly, omitted };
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

/** Detailed outcome of one provider call. */
export interface AiAttempt {
  text: string | null;
  error: string | null;
  /** Diagnostic fields echoed to the console so a failure can be understood. */
  detail?: {
    status?: number;
    finishReason?: string | null;
    completionTokens?: number;
    reasoningTokens?: number;
    bodyPreview?: string;
  };
}

function preview(raw: string, limit = 400): string {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  return collapsed.length > limit ? collapsed.slice(0, limit) + "..." : collapsed;
}

async function callProvider(
  messages: SummaryMessage[],
  context: SummaryContext,
  tokenBudget: number,
): Promise<AiAttempt> {
  const { transcript, usedBotsOnly, omitted } = buildTranscript(messages);
  if (transcript.trim().length === 0) return { text: null, error: "No readable text in this window" };

  const where = [context.guildName, context.channelName ? "#" + context.channelName : null].filter(Boolean).join(" ");
  const scope = [
    "Conversation: " + messages.length + " messages" + (where ? " from " + where : "") + ".",
    usedBotsOnly ? "Every message here was posted by a bot, so summarise what the bots announced." : "",
    omitted > 0 ? omitted + " older message groups were dropped to fit the context window." : "",
  ]
    .filter(Boolean)
    .join(" ");

  const settings = config.summary;
  const body: Record<string, unknown> = {
    model: settings.model,
    temperature: 0.3,
    max_tokens: tokenBudget,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: scope + "\n\n" + transcript },
    ],
  };
  // Providers differ: some honour reasoning_effort, others ignore it. Send it only when asked,
  // so a provider that rejects unknown fields is never surprised.
  if (settings.reasoningEffort) body.reasoning_effort = settings.reasoningEffort;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch(config.summary.baseUrl + "/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + config.summary.apiKey,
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
      return { text: null, error: "Provider returned non-JSON: " + preview(rawText, 120), detail: { status: response.status, bodyPreview: preview(rawText) } };
    }

    const choice = payload.choices?.[0];
    const text = (choice?.message?.content ?? "").trim();
    const usage = payload.usage;
    const reasoningTokens = usage?.completion_tokens_details?.reasoning_tokens ?? 0;
    const completionTokens = usage?.completion_tokens ?? 0;
    const detail = {
      status: response.status,
      finishReason: choice?.finish_reason ?? null,
      completionTokens,
      reasoningTokens,
      bodyPreview: preview(rawText),
    };

    if (text) {
      return { text: text.length > 1200 ? text.slice(0, 1197) + "..." : text, error: null, detail };
    }

    // Reasoning models can spend the entire output budget thinking and return no content.
    if (completionTokens > 0 && reasoningTokens >= completionTokens - 5) {
      return {
        text: null,
        error: "Model used all " + completionTokens + " output tokens on reasoning and produced no answer (max_tokens too small for this model)",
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
      error: message === "This operation was aborted" ? "Provider timed out after 25s" : message.slice(0, 200),
      detail: { bodyPreview: "request threw before a response was received" },
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Retry policy: transient transport errors get one more try, and a reasoning model that burned
 * its whole budget gets one retry with double the tokens - that is a budget problem, not a failure.
 */
export async function summarizeWithApi(messages: SummaryMessage[], context: SummaryContext): Promise<AiAttempt> {
  if (!config.summary.aiEnabled) return { text: null, error: "No SUMMARY_API_KEY configured" };

  const settings = config.summary;
  const baseBudget = settings.maxTokens;
  const first = await callProvider(messages, context, baseBudget);
  if (first.text) return first;

  const burnedOnReasoning = /output tokens on reasoning/i.test(first.error ?? "");
  if (burnedOnReasoning) {
    const biggerBudget = Math.min(32_000, baseBudget * 2);
    console.warn(
      "[summary] " + first.error + " - retrying with max_tokens=" + biggerBudget +
        " (thinking " + settings.thinkingBudget + " + answer " + settings.answerTokens + ")",
    );
    const retry = await callProvider(messages, context, biggerBudget);
    if (retry.text) return retry;
    return {
      ...retry,
      error:
        (retry.error ?? "retry failed") +
        " (after raising max_tokens to " + biggerBudget + "; set SUMMARY_THINKING_BUDGET / SUMMARY_ANSWER_TOKENS or settings.json)",
    };
  }

  if (isRetryable(first.error)) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    return callProvider(messages, context, baseBudget);
  }
  return first;
}

function isRetryable(error: string | null): boolean {
  if (!error) return false;
  return /timed out|fetch failed|ECONNRESET|502|503|504|429/i.test(error);
}

/**
 * Summarise a transcript. The AI engine runs whenever it is configured; if the provider fails
 * the offline engine still answers, but the caller is told why so the reply can say so instead
 * of quietly pretending the AI summary ran.
 */
export async function summarize(
  messages: SummaryMessage[],
  truncated: boolean,
  context: SummaryContext = {},
): Promise<SummaryResult> {
  const local = summarizeLocally(messages, truncated);
  if (messages.length === 0) return local;
  if (!config.summary.aiEnabled) return local;

  const attempt = await summarizeWithApi(messages, context);
  if (!attempt.text) {
    const d = attempt.detail;
    console.error("[summary] AI summarisation failed:", attempt.error);
    if (d) {
      console.error(
        "[summary] provider detail: status=" + (d.status ?? "n/a") +
          " finish_reason=" + (d.finishReason ?? "n/a") +
          " completion_tokens=" + (d.completionTokens ?? "n/a") +
          " reasoning_tokens=" + (d.reasoningTokens ?? "n/a") +
          " model=" + config.summary.model,
      );
      if (d.bodyPreview) console.error("[summary] provider body: " + d.bodyPreview);
    }
    return { ...local, aiError: attempt.error, localBecause: "ai_failed" };
  }
  return { ...local, summary: attempt.text, engine: "ai", aiError: null };
}

/** What /summarize will do right now - shown in the panel and the boot log. */
export function summarizerInfo(): {
  engine: "ai" | "local";
  model: string | null;
  baseUrl: string | null;
  maxMessages: number;
  thinkingBudget: number;
  answerTokens: number;
  reasoningEffort: string | null;
  source: "env" | "settings.json" | "defaults";
} {
  const settings = config.summary;
  return {
    engine: settings.aiEnabled ? "ai" : "local",
    model: settings.aiEnabled ? settings.model : null,
    baseUrl: settings.aiEnabled ? settings.baseUrl : null,
    maxMessages: settings.maxMessages,
    thinkingBudget: settings.thinkingBudget,
    answerTokens: settings.answerTokens,
    reasoningEffort: settings.reasoningEffort,
    source: settings.source,
  };
}

/** Channel gating: an allow-list, when configured, limits where /summarize may run. */
export function isAllowedChannel(channelId: string): boolean {
  if (config.summary.allowedChannelIds.length === 0) return true;
  return config.summary.allowedChannelIds.includes(channelId);
}

/** Relative "when" label used in the embed footer. */
export function relativeWindow(iso: string, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + "m ago";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + "h ago";
  return Math.floor(hours / 24) + "d ago";
}

function engineLabel(result: SummaryResult): string {
  if (result.engine === "ai") return "AI summary";
  return result.localBecause === "ai_failed" ? "Offline summary (AI failed)" : "Offline summary";
}

function truncateFooter(text: string): string {
  return text.length > 120 ? text.slice(0, 117) + "..." : text;
}

/** The embed /summarize replies with. Kept separate so its shape can be tested. */
export function buildSummaryEmbed(result: SummaryResult): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle("Summary of the last " + result.messageCount + (result.messageCount === 1 ? " message" : " messages"))
    .setColor(0x45d6b1)
    .setDescription(result.summary)
    .setFooter({
      text:
        engineLabel(result) +
        " - " +
        result.participantCount +
        (result.participantCount === 1 ? " participant" : " participants") +
        (result.from ? " - window " + relativeWindow(result.from) + " to now" : "") +
        (result.aiError ? " - AI unavailable: " + truncateFooter(result.aiError) : ""),
    });
  return embed;
}
