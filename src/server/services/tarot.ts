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

interface DrawResponse {
  order?: number[];
  cutIndex?: number;
  reversed?: boolean[];
  error?: string;
}

export interface DrawnCard {
  position: number;
  card: TarotCard;
  reversed: boolean;
}

export class TarotError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

async function callApi(body: Record<string, unknown>): Promise<DrawResponse> {
  const settings = tarotSettings();
  if (!settings.enabled) {
    throw new TarotError("not_configured", "OURTAROT_API_KEY is not set, so /draw is unavailable.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(settings.baseUrl + "/api/draw", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        OURTAROT_API_KEY: settings.apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const raw = await response.text();
    let payload: DrawResponse | Record<string, unknown> | null = null;
    try {
      payload = raw ? (JSON.parse(raw) as DrawResponse) : null;
    } catch {
      throw new TarotError("bad_response", "Tarot service returned non-JSON: " + raw.slice(0, 80));
    }
    if (!response.ok) {
      const errorObj = (payload as { error?: string | { message?: string; code?: string } }).error;
      const message =
        typeof errorObj === "string"
          ? errorObj
          : errorObj?.message ?? "HTTP " + response.status;
      const code = (typeof errorObj === "object" && errorObj?.code) || "provider_error";
      throw new TarotError(code, message);
    }
    return (payload ?? {}) as DrawResponse;
  } catch (error) {
    if (error instanceof TarotError) throw error;
    const message = error instanceof Error ? error.message : "request failed";
    throw new TarotError("unreachable", message === "This operation was aborted" ? "Tarot service timed out" : message);
  } finally {
    clearTimeout(timeout);
  }
}

/** Full draw: shuffle 78 cards, cut the deck, then orient each drawn card. */
export async function drawCards(count: number): Promise<DrawnCard[]> {
  if (!Number.isInteger(count) || count < 1 || count > DECK_SIZE) {
    throw new TarotError("bad_count", "Pick between 1 and " + DECK_SIZE + " cards.");
  }

  const shuffled = await callApi({ action: "shuffle", size: DECK_SIZE, rounds: 3 });
  if (!shuffled.order || shuffled.order.length !== DECK_SIZE) {
    throw new TarotError("bad_shuffle", "Tarot service returned an incomplete deck");
  }

  const cut = await callApi({ action: "cut", order: shuffled.order });
  const order = cut.order ?? shuffled.order;

  const orientation = await callApi({ action: "orient", count });
  const reversed = orientation.reversed ?? [];

  return order.slice(0, count).map((deckIndex, position) => ({
    position: position + 1,
    card: cardAt(deckIndex),
    reversed: Boolean(reversed[position]),
  }));
}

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

/** Plain-text rendering used by the slash command and the panel preview. */
export function renderReading(spread: Spread, cards: DrawnCard[], language: TarotLanguage = "th"): string {
  return cards
    .map((drawn, index) => formatCard(drawn, positionLabel(spread, index, language), language))
    .join("\n");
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
      // the space a single card needs, and a hard cut mid-sentence reads as a bug.
      maxChars: readingCharBudget(spread.count),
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
} {
  const settings = config.summary;
  return {
    interpretation: settings.aiEnabled ? "ai" : "local",
    provider: settings.provider,
    model: settings.aiEnabled ? settings.model : null,
    language: readingLanguage(),
  };
}

/** How much interpretation text a spread of this size may produce. */
export function readingCharBudget(cardCount: number): number {
  // Thai characters carry more meaning per sign than Latin ones, but a one-card reading still
  // needs room for a full paragraph - a tight floor cut the answer off mid-word.
  const base = tarotSettings().language === "en" ? 500 : 600;
  const perCard = tarotSettings().language === "en" ? 300 : 260;
  const floor = tarotSettings().language === "en" ? 700 : 900;
  const ceiling = tarotSettings().language === "en" ? 2600 : 2200;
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
