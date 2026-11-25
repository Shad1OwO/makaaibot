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
  "You summarise Discord conversations for a server moderator.",
  "Write 3-6 short bullet points: what was discussed, any decisions, any open questions or requests.",
  "Be factual and neutral. Mention usernames only when useful.",
  "Do not invent details. Do not add commentary, greetings or disclaimers.",
  "Keep it under 1000 characters.",
].join(" ");

interface ChatCompletionResponse {
  choices?: { message?: { content?: string } }[];
  error?: { message?: string };
}

async function summarizeWithApi(messages: SummaryMessage[]): Promise<string | null> {
  if (!config.summary.aiEnabled) return null;
  const transcript = messages
    .map((message) => message.author + ": " + (message.content.length > 400 ? message.content.slice(0, 400) + "..." : message.content))
    .join("\n");
  const body = {
    model: config.summary.model,
    temperature: 0.2,
    max_tokens: 400,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: "Summarise the following " + messages.length + " messages:\n\n" + transcript },
    ],
  };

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
    const payload = (await response.json().catch(() => null)) as ChatCompletionResponse | null;
    if (!response.ok) {
      console.warn("[summary] provider error " + response.status + ": " + (payload?.error?.message ?? "unknown"));
      return null;
    }
    const text = payload?.choices?.[0]?.message?.content?.trim();
    if (!text) return null;
    return text.length > 1024 ? text.slice(0, 1021) + "..." : text;
  } catch (error) {
    console.warn("[summary] provider unreachable:", error instanceof Error ? error.message : error);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/** Summarise a transcript, falling back to the local engine if the provider fails. */
export async function summarize(messages: SummaryMessage[], truncated: boolean): Promise<SummaryResult> {
  const local = summarizeLocally(messages, truncated);
  if (!config.summary.aiEnabled || messages.length === 0) return local;
  const aiText = await summarizeWithApi(messages);
  if (!aiText) return local;
  return { ...local, summary: aiText, engine: "ai" };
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

/** The embed /summarize replies with. Kept separate so its shape can be tested. */
export function buildSummaryEmbed(result: SummaryResult): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle("Summary of the last " + result.messageCount + (result.messageCount === 1 ? " message" : " messages"))
    .setColor(0x45d6b1)
    .setDescription(result.summary)
    .setFooter({
      text:
        (result.engine === "ai" ? "AI summary" : "Local summary") +
        " - " +
        result.participantCount +
        (result.participantCount === 1 ? " participant" : " participants") +
        (result.from ? " - window " + relativeWindow(result.from) + " to now" : ""),
    });
  return embed;
}
