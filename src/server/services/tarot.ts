import { config, tarotSettings } from "../config.js";
import { askModel } from "./ai.js";
import {
  buildReadingPrompt,
  cardMeaning,
  cardName,
  interpretLocally,
  looksLikeLanguage,
  normaliseLanguage,
  orientationLabel,
  positionLabel,
  readingSystemPrompt,
  readingText,
  spreadLabel,
  type ReadingText,
  type TarotLanguage,
} from "./tarot-text.js";

/* ------------------------------------------------------------------- deck */

export interface TarotCard {
  id: string;
  name: string;
  /** Major arcana has no suit/rank. */
  suit: "Wands" | "Cups" | "Swords" | "Pentacles" | null;
  rank: string | null;
}

const MAJORS: [string, string][] = [
  ["fool", "The Fool"],
  ["magician", "The Magician"],
  ["priestess", "The High Priestess"],
  ["empress", "The Empress"],
  ["emperor", "The Emperor"],
  ["hierophant", "The Hierophant"],
  ["lovers", "The Lovers"],
  ["chariot", "The Chariot"],
  ["strength", "Strength"],
  ["hermit", "The Hermit"],
  ["wheel-of-fortune", "Wheel of Fortune"],
  ["justice", "Justice"],
  ["hanged-man", "The Hanged Man"],
  ["death", "Death"],
  ["temperance", "Temperance"],
  ["devil", "The Devil"],
  ["tower", "The Tower"],
  ["star", "The Star"],
  ["moon", "The Moon"],
  ["sun", "The Sun"],
  ["judgement", "Judgement"],
  ["world", "The World"],
];

const RANKS = ["Ace", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Page", "Knight", "Queen", "King"] as const;
const SUITS = ["Wands", "Cups", "Swords", "Pentacles"] as const;

/** The 78-card deck, index-compatible with the API order (0..77). */
export const DECK: TarotCard[] = [
  ...MAJORS.map(([id, name]) => ({ id, name, suit: null, rank: null })),
  ...SUITS.flatMap((suit) =>
    RANKS.map((rank) => ({
      id: rank.toLowerCase() + "-of-" + suit.toLowerCase(),
      name: rank + " of " + suit,
      suit,
      rank,
    })),
  ),
];

export const DECK_SIZE = DECK.length;

export function cardAt(index: number): TarotCard {
  return DECK[index] ?? { id: "unknown", name: "Unknown card", suit: null, rank: null };
}

/* -------------------------------------------------------------------- api */

/**
 * One OurTarot reply. Every action answers with a different field, and validation of what
 * came back happens per action - a truncated deck must never reach a reading.
 */
interface DrawResponse {
  order?: number[];
  cutIndex?: number;
  reversed?: boolean[];
  error?: string | { code?: string; message?: string };
}

export interface DrawnCard {
  position: number;
  card: TarotCard;
  reversed: boolean;
}

/** How a draw is performed: count, and whether the API may flip cards. */
export interface DrawOptions {
  count: number;
  /** Reversals are opt-in on the API; without `enabled` every card is upright. */
  reversedEnabled: boolean;
  /** Chance (0..1) that a card comes back reversed. Only meaningful when enabled. */
  reversedRate: number;
}

export class TarotError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * One API call.
 *
 * The service takes a full endpoint URL and authenticates with `Authorization: api-key <key>`;
 * sending the legacy `OURTAROT_API_KEY` header alongside it makes the request fail, so only
 * the one header is set. Errors arrive as either a string (`{"error":"..."}`) or an object
 * (`{"error":{"code":"..."}}`), and both are surfaced here.
 */
async function callApi(body: Record<string, unknown>): Promise<DrawResponse> {
  const settings = tarotSettings();
  if (!settings.enabled) {
    throw new TarotError("not_configured", "OURTAROT_API_KEY is not set, so /draw is unavailable.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  let remaining: string | null = null;
  try {
    const response = await fetch(settings.apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "api-key " + settings.apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    remaining = response.headers.get("x-ratelimit-remaining");

    const raw = await response.text();
    let payload: DrawResponse | null = null;
    try {
      payload = raw ? (JSON.parse(raw) as DrawResponse) : null;
    } catch {
      throw new TarotError("bad_response", "Tarot service returned non-JSON: " + raw.slice(0, 80));
    }

    if (!response.ok) {
      const errorObj = payload?.error;
      const message =
        typeof errorObj === "string" ? errorObj : errorObj?.message ?? "HTTP " + response.status;
      const code =
        (typeof errorObj === "object" && errorObj?.code) ||
        (response.status === 429 ? "rate_limited" : "provider_error");
      if (response.status === 429) {
        throw new TarotError(
          "rate_limited",
          "The tarot service is busy (" + (remaining ? remaining + " calls left" : "rate limit reached") + "). Try again in a minute.",
        );
      }
      throw new TarotError(code, message);
    }
    if (!payload) throw new TarotError("bad_response", "Tarot service returned an empty body");
    return payload;
  } catch (error) {
    if (error instanceof TarotError) throw error;
    const message = error instanceof Error ? error.message : "request failed";
    throw new TarotError("unreachable", message === "This operation was aborted" ? "Tarot service timed out" : message);
  } finally {
    clearTimeout(timeout);
  }
}

/** A deck order must list every card index exactly once, or the draw is meaningless. */
function isCompleteOrder(order: unknown): order is number[] {
  if (!Array.isArray(order) || order.length !== DECK_SIZE) return false;
  const seen = new Set<number>();
  for (const value of order) {
    if (!Number.isInteger(value) || value < 0 || value >= DECK_SIZE) return false;
    seen.add(value);
  }
  return seen.size === DECK_SIZE;
}

/**
 * Draw cards: shuffle the deck, cut it, then ask the service which cards are reversed.
 *
 * All three calls are required - the API has no single "draw N cards" action, and the cut
 * returns the order that the top cards are taken from.
 */
export async function drawCards(options: number | DrawOptions): Promise<DrawnCard[]> {
  const settings = tarotSettings();
  const resolved: DrawOptions =
    typeof options === "number"
      ? { count: options, reversedEnabled: settings.reversedEnabled, reversedRate: settings.reversedRate }
      : options;
  const { count, reversedEnabled, reversedRate } = resolved;

  if (!Number.isInteger(count) || count < 1 || count > DECK_SIZE) {
    throw new TarotError("bad_count", "Pick between 1 and " + DECK_SIZE + " cards.");
  }

  const shuffled = await callApi({ action: "shuffle", size: DECK_SIZE, rounds: 3 });
  if (!isCompleteOrder(shuffled.order)) {
    throw new TarotError("bad_shuffle", "Tarot service returned an incomplete deck");
  }

  const cut = await callApi({ action: "cut", order: shuffled.order });
  if (!isCompleteOrder(cut.order)) {
    throw new TarotError("bad_cut", "Tarot service returned an invalid cut");
  }

  // Reversals are opt-in: ask for them with a rate, otherwise let every card stay upright.
  const orientation = await callApi(
    reversedEnabled
      ? { action: "orient", count, enabled: true, rate: Math.min(1, Math.max(0, reversedRate)) }
      : { action: "orient", count },
  );
  const reversed = orientation.reversed ?? [];
  if (!Array.isArray(reversed) || reversed.length !== count) {
    throw new TarotError("bad_orient", "Tarot service returned " + reversed.length + " orientations for " + count + " cards");
  }

  return cut.order.slice(0, count).map((deckIndex, position) => ({
    position: position + 1,
    card: cardAt(deckIndex),
    reversed: Boolean(reversed[position]),
  }));
}

/** How many API calls one draw costs (shuffle, cut, orient); the service allows 60 per window. */
export const DRAWS_PER_CALL_LIMIT = 3;

/* ---------------------------------------------------------------- spreads */

export interface Spread {
  key: string;
  /** English label, kept for the API and for logs. */
  label: string;
  count: number;
  /** English position names, kept for the API and for logs. */
  positions: string[];
  /** Display text per language; Thai is the bot's default. */
  text: Record<TarotLanguage, { label: string; positions: string[] }>;
}

export const SPREADS: Spread[] = [
  {
    key: "single",
    label: "One card",
    count: 1,
    positions: ["The card"],
    text: {
      en: { label: "One card", positions: ["The card"] },
      th: { label: "ไพ่ใบเดียว", positions: ["ไพ่ใบนี้"] },
    },
  },
  {
    key: "three",
    label: "Past - Present - Future",
    count: 3,
    positions: ["Past", "Present", "Future"],
    text: {
      en: { label: "Past - Present - Future", positions: ["Past", "Present", "Future"] },
      th: { label: "อดีต - ปัจจุบัน - อนาคต", positions: ["อดีต", "ปัจจุบัน", "อนาคต"] },
    },
  },
  {
    key: "five",
    label: "Cross",
    count: 5,
    positions: ["Situation", "Challenge", "Advice", "Outcome", "Hidden influence"],
    text: {
      en: { label: "Cross", positions: ["Situation", "Challenge", "Advice", "Outcome", "Hidden influence"] },
      th: { label: "กากบาท", positions: ["สถานการณ์", "ความท้าทาย", "คำแนะนำ", "ผลลัพธ์", "อิทธิพลที่ซ่อนอยู่"] },
    },
  },
  {
    key: "seven",
    label: "Horseshoe",
    count: 7,
    positions: ["Past", "Present", "Hidden", "Obstacle", "External", "Advice", "Outcome"],
    text: {
      en: { label: "Horseshoe", positions: ["Past", "Present", "Hidden", "Obstacle", "External", "Advice", "Outcome"] },
      th: { label: "เกือกม้า", positions: ["อดีต", "ปัจจุบัน", "สิ่งที่ซ่อนอยู่", "อุปสรรค", "ปัจจัยภายนอก", "คำแนะนำ", "ผลลัพธ์"] },
    },
  },
  {
    // The whole deck, one position per card: a full read rather than a spread.
    key: "deck",
    label: "Full deck",
    count: DECK_SIZE,
    positions: Array.from({ length: DECK_SIZE }, (_, index) => "Card " + (index + 1)),
    text: {
      en: { label: "Full deck (78 cards)", positions: Array.from({ length: DECK_SIZE }, (_, index) => "Card " + (index + 1)) },
      th: { label: "ทั้งสำรับ (78 ใบ)", positions: Array.from({ length: DECK_SIZE }, (_, index) => "ใบที่ " + (index + 1)) },
    },
  },
];

export function spreadByKey(key: string): Spread | undefined {
  return SPREADS.find((spread) => spread.key === key);
}

/* --------------------------------------------------------------- rendering */

/** Language for every human-facing string in a reading. */
export function readingLanguage(): TarotLanguage {
  return normaliseLanguage(tarotSettings().language);
}

export function formatCard(drawn: DrawnCard, position?: string, language: TarotLanguage = "th"): string {
  const label = position ? "**" + position + "**: " : "";
  return label + cardName(drawn.card, language) + " " + orientationLabel(drawn.reversed, language);
}

/**
 * Plain-text rendering used by the slash command and the panel preview.
 *
 * Small spreads name every position. A full-deck read would overflow the embed, so it is
 * compacted into one line per suit/major group instead of 78 labelled paragraphs.
 */
export function renderReading(spread: Spread, cards: DrawnCard[], language: TarotLanguage = "th"): string {
  if (cards.length <= 10) {
    return cards
      .map((drawn, index) => formatCard(drawn, positionLabel(spread, index, language), language))
      .join("\n");
  }
  return compactDeckReading(cards, language);
}

/** Compact list for a whole-deck read: card names only, wrapped at Discord's field limit. */
export function compactDeckReading(cards: DrawnCard[], language: TarotLanguage = "th"): string {
  const entries = cards.map((drawn) => cardName(drawn.card, language) + (drawn.reversed ? " ↺" : ""));
  const lines: string[] = [];
  let current = "";
  for (const entry of entries) {
    const next = current ? current + " · " + entry : entry;
    if (next.length > 900) {
      lines.push(current);
      current = entry;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.join("\n");
}

/** Deterministic short id for the reading, handy for logs and the panel. */
export function readingSignature(cards: DrawnCard[]): string {
  return cards.map((drawn) => drawn.card.id + (drawn.reversed ? "~r" : "~u")).join(" ");
}

/* ---------------------------------------------------------- interpretation */

export interface ReadingInterpretation {
  /** Interpretation text ready for an embed field. */
  text: string;
  engine: "ai" | "local";
  /** Which language the text is in, so a reply can say so. */
  language: TarotLanguage;
  /** Set when the AI was configured but failed. */
  aiError?: string | null;
  /** Why the offline reader answered, when it did. */
  localBecause?: "ai_failed" | "no_api_key";
}

/** Deterministic reading in the requested language. */
export function readerFallback(
  spread: Spread,
  cards: DrawnCard[],
  question: string,
  language: TarotLanguage = "th",
): string {
  return interpretLocally(spread, cards, question, language);
}

/**
 * Interpret a drawn spread with the AI when it is configured.
 *
 * The cards must still be shown even when the provider is down, so a failure returns the
 * deterministic reading plus the reason - the caller decides how loudly to say so.
 */
export async function interpretReading(
  spread: Spread,
  cards: DrawnCard[],
  question: string,
  language: TarotLanguage = readingLanguage(),
): Promise<ReadingInterpretation> {
  const local = interpretLocally(spread, cards, question, language);
  if (!config.summary.aiEnabled) {
    return { text: local, engine: "local", language, localBecause: "no_api_key" };
  }

  const prompt = buildReadingPrompt(spread, cards, question, language);
  const attempt = await askModel(
    {
      system: prompt.system,
      user: prompt.user,
      maxTokens: config.summary.maxTokens,
      temperature: 0.7,
      // Room scales with the number of positions: a 7-card horseshoe cannot be described in
      // the space a single card needs, and a hard cut mid-sentence reads as a bug. A deck read
      // is an overview with a fixed budget, so it must not scale up to 78 positions.
      maxChars: readingCharBudget(cards.length),
    },
    "draw",
  );

  if (!attempt.text) {
    const d = attempt.detail;
    console.error("[draw] tarot interpretation failed:", attempt.error);
    if (d) {
      console.error(
        "[draw] provider detail: status=" + (d.status ?? "n/a") +
          " finish_reason=" + (d.finishReason ?? "n/a") +
          " completion_tokens=" + (d.completionTokens ?? "n/a") +
          " reasoning_tokens=" + (d.reasoningTokens ?? "n/a") +
          " model=" + config.summary.model,
      );
      if (d.bodyPreview) console.error("[draw] provider body: " + d.bodyPreview);
    }
    return { text: local, engine: "local", language, aiError: attempt.error, localBecause: "ai_failed" };
  }

  // A model that answers in the wrong language is worse than an honest fallback:
  // the reply would look fine but read as someone else's words.
  if (!looksLikeLanguage(attempt.text, language)) {
    console.warn("[draw] model answered in the wrong language (wanted " + language + ") - using the built-in reading");
    return {
      text: local,
      engine: "local",
      language,
      aiError: "Model answered in the wrong language",
      localBecause: "ai_failed",
    };
  }

  return { text: attempt.text, engine: "ai", language, aiError: null };
}

/** What /draw will do right now - shown in the panel next to the summarizer engine. */
export function tarotInfo(): {
  interpretation: "ai" | "local";
  provider: "openai" | "gemini";
  model: string | null;
  language: TarotLanguage;
  /** Whether cards may come back reversed, and how often. */
  reversedEnabled: boolean;
  reversedRate: number;
  /** Whether the endpoint the API expects has been configured with a key. */
  configured: boolean;
} {
  const settings = config.summary;
  const tarot = tarotSettings();
  return {
    interpretation: settings.aiEnabled ? "ai" : "local",
    provider: settings.provider,
    model: settings.aiEnabled ? settings.model : null,
    language: readingLanguage(),
    reversedEnabled: tarot.reversedEnabled,
    reversedRate: tarot.reversedRate,
    configured: tarot.enabled,
  };
}

/** How much interpretation text this draw may produce. */
export function readingCharBudget(cardCount: number): number {
  const english = tarotSettings().language === "en";
  // A deck overview is three short paragraphs about pattern, not a paragraph per card.
  if (cardCount > 10) return english ? 1400 : 1300;
  // Thai characters carry more meaning per sign than Latin ones, but a one-card reading still
  // needs room for a full paragraph - a tight floor cut the answer off mid-word.
  const base = english ? 500 : 600;
  const perCard = english ? 300 : 260;
  const floor = english ? 700 : 900;
  const ceiling = english ? 2600 : 2200;
  return Math.min(ceiling, Math.max(floor, base + cardCount * perCard));
}

/** Discord caps one embed field at 1024 characters; readings are split on paragraph edges. */
export const EMBED_FIELD_LIMIT = 1024;

/**
 * Split an interpretation into embed fields without breaking a sentence in half.
 *
 * Paragraphs stay whole when they fit; a paragraph longer than the limit is broken at the last
 * sentence end that still fits, then at a word boundary, and only then hard.
 */
export function splitForFields(text: string, limit = EMBED_FIELD_LIMIT): string[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const fields: string[] = [];
  let current = "";

  const flush = () => {
    if (current.trim()) fields.push(current.trim());
    current = "";
  };

  for (const paragraph of paragraphs) {
    if (paragraph.length > limit) {
      flush();
      let rest = paragraph;
      while (rest.length > limit) {
        const window = rest.slice(0, limit);
        const sentenceEnd = Math.max(window.lastIndexOf(". "), window.lastIndexOf("! "), window.lastIndexOf("? "));
        const wordEnd = window.lastIndexOf(" ");
        const at = sentenceEnd > limit * 0.4 ? sentenceEnd + 1 : wordEnd > limit * 0.4 ? wordEnd : limit;
        fields.push(rest.slice(0, at).trim());
        rest = rest.slice(at).trim();
      }
      if (rest) current = rest;
      continue;
    }
    const joined = current ? current + "\n\n" + paragraph : paragraph;
    if (joined.length > limit) {
      flush();
      current = paragraph;
    } else {
      current = joined;
    }
  }
  flush();
  return fields;
}

export {
  buildReadingPrompt,
  cardMeaning,
  cardName,
  interpretLocally,
  normaliseLanguage,
  orientationLabel,
  positionLabel,
  readingText,
  readingSystemPrompt,
  spreadLabel,
};
export type { ReadingText, TarotLanguage };