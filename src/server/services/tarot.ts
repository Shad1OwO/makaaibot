import { config, tarotSettings } from "../config.js";
import { askModel } from "./ai.js";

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
  label: string;
  count: number;
  positions: string[];
}

export const SPREADS: Spread[] = [
  { key: "single", label: "One card", count: 1, positions: ["The card"] },
  { key: "three", label: "Past - Present - Future", count: 3, positions: ["Past", "Present", "Future"] },
  { key: "five", label: "Cross", count: 5, positions: ["Situation", "Challenge", "Advice", "Outcome", "Hidden influence"] },
  { key: "seven", label: "Horseshoe", count: 7, positions: ["Past", "Present", "Hidden", "Obstacle", "External", "Advice", "Outcome"] },
];

export function spreadByKey(key: string): Spread | undefined {
  return SPREADS.find((spread) => spread.key === key);
}

/* --------------------------------------------------------------- rendering */

export function formatCard(drawn: DrawnCard, positionLabel?: string): string {
  const label = positionLabel ? "**" + positionLabel + "**: " : "";
  return label + drawn.card.name + (drawn.reversed ? " (reversed)" : " (upright)");
}

/** Plain-text rendering used by the slash command and the panel preview. */
export function renderReading(spread: Spread, cards: DrawnCard[]): string {
  return cards
    .map((drawn, index) => formatCard(drawn, spread.positions[index] ?? "Card " + (index + 1)))
    .join("\n");
}

/** Deterministic short id for the reading, handy for logs and the panel. */
export function readingSignature(cards: DrawnCard[]): string {
  return cards.map((drawn) => drawn.card.id + (drawn.reversed ? "~r" : "~u")).join(" ");
}

/* ---------------------------------------------------------- interpretation */

/**
 * Card meanings used when the AI is unavailable.
 *
 * Majors are spelled out individually; minors are composed from a rank and a suit so the
 * table stays honest without shipping 78 near-identical paragraphs.
 */
const MAJOR_MEANINGS: Record<string, { upright: string; reversed: string }> = {
  fool: {
    upright: "a fresh start and a leap worth taking, before you talk yourself out of it",
    reversed: "a leap avoided, or one taken without looking at where it lands",
  },
  magician: {
    upright: "the skill and resources you already have, ready to be put to work",
    reversed: "talent left untapped, or effort spent on making things look right",
  },
  priestess: {
    upright: "knowledge that has not surfaced yet - trust the read you cannot explain",
    reversed: "a gut feeling ignored, or something kept hidden longer than it should be",
  },
  empress: {
    upright: "growth that needs tending rather than forcing",
    reversed: "a creative block, or giving to everyone except yourself",
  },
  emperor: {
    upright: "structure, boundaries and someone owning the decision",
    reversed: "rigidity, a power struggle, or leadership that has gone quiet",
  },
  hierophant: {
    upright: "tradition and guidance - who or what taught you this?",
    reversed: "a rule questioned, or ritual repeated long after it stopped meaning anything",
  },
  lovers: {
    upright: "a real choice between values, and alignment once it is made",
    reversed: "mixed signals, or a choice that splits you against yourself",
  },
  chariot: {
    upright: "momentum under discipline - you steer by holding the reins evenly",
    reversed: "effort scattered in every direction, or drive that stalled",
  },
  strength: {
    upright: "patience doing the work that force cannot",
    reversed: "self-doubt, or force applied where patience was asked for",
  },
  hermit: {
    upright: "deliberate solitude to find your own answer",
    reversed: "isolation, or avoiding the answer you already suspect",
  },
  "wheel-of-fortune": {
    upright: "cycles and timing - something turns now whether or not you push",
    reversed: "resistance to a change that has already begun",
  },
  justice: {
    upright: "fairness and consequence - what you set in motion comes back even",
    reversed: "bias, or an imbalance nobody wants to name",
  },
  "hanged-man": {
    upright: "a useful pause, and a perspective only available upside down",
    reversed: "stalling dressed up as patience, or a sacrifice you refuse to make",
  },
  death: {
    upright: "an ending that clears space - not a warning, a door",
    reversed: "holding on to something that is already over",
  },
  temperance: {
    upright: "balance found by blending, not by choosing one extreme",
    reversed: "excess, impatience, or swinging harder than needed",
  },
  devil: {
    upright: "an attachment or bargain worth naming out loud",
    reversed: "the dependence loosening, now that you can see it clearly",
  },
  tower: {
    upright: "a sudden upheaval, a truth that breaks the shell around it",
    reversed: "a collapse survived, or shock that has not landed yet",
  },
  star: {
    upright: "quiet hope and healing that has already started",
    reversed: "discouraged hope, or healing that needs more time than you planned",
  },
  moon: {
    upright: "uncertainty, dreams, and something not said out loud yet",
    reversed: "clarity returning, or a fear losing its grip",
  },
  sun: {
    upright: "open success, vitality and things finally in the light",
    reversed: "a partial win - delayed, not denied",
  },
  judgement: {
    upright: "an honest review of where you have been, and a call to act",
    reversed: "self-doubt, or a summons you keep ignoring",
  },
  world: {
    upright: "completion and arrival - the loop closes",
    reversed: "almost finished, with one step still owed",
  },
};

const RANK_MEANINGS: Record<string, string> = {
  Ace: "a beginning worth taking",
  Two: "a balance held between two pulls",
  Three: "first tangible progress",
  Four: "stability that could harden into a wall",
  Five: "friction, and a real loss to account for",
  Six: "cooperation, and give that has to be returned",
  Seven: "assessing before committing",
  Eight: "steady movement, practice starting to pay",
  Nine: "nearly there, and standing on your own",
  Ten: "a full cycle and the weight it carries",
  Page: "a message, and a beginner's curiosity",
  Knight: "a pursuit in motion",
  Queen: "mastery that runs inward",
  King: "mastery that runs outward",
};

const SUIT_THEMES = {
  Wands: "drive, creative spark and ambition",
  Cups: "feelings, connection and intuition",
  Swords: "thought, communication and conflict",
  Pentacles: "work, money and the physical world",
} as const;

/** Meaning for one card. Reversed swaps to the inward/blocked phrasing. */
export function cardMeaning(card: TarotCard, reversed: boolean): { upright: string; reversed: string } {
  const major = MAJOR_MEANINGS[card.id];
  if (major) return major;
  const rank = RANK_MEANINGS[card.rank ?? ""] ?? "a moment to look at closely";
  const theme = SUIT_THEMES[card.suit as keyof typeof SUIT_THEMES] ?? "whatever this asks of you";
  const upright = rank + " in " + theme;
  return { upright, reversed: "the same energy held back, inverted or turned inward: " + upright };
}

export interface ReadingInterpretation {
  /** Interpretation text ready for an embed field. */
  text: string;
  engine: "ai" | "local";
  /** Set when the AI was configured but failed. */
  aiError?: string | null;
  /** Why the offline reader answered, when it did. */
  localBecause?: "ai_failed" | "no_api_key";
}

const INTERPRET_SYSTEM_PROMPT = [
  "You are reading tarot cards for someone in a Discord server, in the voice of a thoughtful reader rather than a fortune teller.",
  "Interpret the cards as a connected story: each position colours the next, and the cards should be read together, not one at a time.",
  "Give one short paragraph per card (one or two sentences) that ties the card's symbolism to that specific position, then finish with two or three sentences that answer the question directly, if one was asked.",
  "A three-card spread deserves more detail than a seven-card one: spend your space on the cards that matter, not equally on every position.",
  "Be concrete and grounded. Describe tendencies and choices, never certainties - no promises, no medical, legal or financial advice, no predictions of death or disaster.",
  "Naming the card is useful; reciting generic keyword lists is not.",
  "Never greet, never explain what you were asked to do, never mention that you are an AI.",
  "Write in the language the question was asked in (Thai stays Thai); if no question was given, use English.",
  "Stay under 900 characters.",
].join(" ");

/** The model input for one reading. Exported so the prompt can be tested without a provider. */
export function buildReadingPrompt(
  spread: Spread,
  cards: DrawnCard[],
  question: string,
): { system: string; user: string } {
  const lines = cards.map((drawn, index) => {
    const position = spread.positions[index] ?? "Card " + (index + 1);
    return "- " + position + ": " + drawn.card.name + (drawn.reversed ? " (reversed)" : " (upright)") +
      " - " + cardMeaning(drawn.card, drawn.reversed).upright;
  });

  const user = [
    "Spread: " + spread.label + ".",
    question ? "Their question: " + question : "They asked for a general reading.",
    "",
    "Cards:",
    ...lines,
  ].join("\n");

  return { system: INTERPRET_SYSTEM_PROMPT, user };
}

/** Deterministic interpretation used when no AI provider is configured, or when it fails. */
export function interpretLocally(spread: Spread, cards: DrawnCard[], question: string): string {
  const lines = cards.map((drawn, index) => {
    const position = spread.positions[index] ?? "Card " + (index + 1);
    const meaning = cardMeaning(drawn.card, drawn.reversed);
    return (
      "**" + position + " - " + drawn.card.name + (drawn.reversed ? " (reversed)" : " (upright)") + "**: " +
      (drawn.reversed ? meaning.reversed : meaning.upright)
    );
  });

  const closing = question
    ? "Read theme: the cards answer \"" + question.slice(0, 160) + "\" by asking which of these pulls you are actually following."
    : "Read theme: look for the card that gives off the most heat - that is where the spread is pointing.";

  return [...lines, "", closing].join("\n");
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
): Promise<ReadingInterpretation> {
  const local = interpretLocally(spread, cards, question);
  if (!config.summary.aiEnabled) return { text: local, engine: "local", localBecause: "no_api_key" };

  const prompt = buildReadingPrompt(spread, cards, question);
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
    return { text: local, engine: "local", aiError: attempt.error, localBecause: "ai_failed" };
  }
  return { text: attempt.text, engine: "ai", aiError: null };
}

/** What /draw will do right now - shown in the panel next to the summarizer engine. */
export function tarotInfo(): { interpretation: "ai" | "local"; model: string | null } {
  const settings = config.summary;
  return {
    interpretation: settings.aiEnabled ? "ai" : "local",
    model: settings.aiEnabled ? settings.model : null,
  };
}

/** How much interpretation text a spread of this size may produce. */
export function readingCharBudget(cardCount: number): number {
  return Math.min(2600, Math.max(700, 500 + cardCount * 300));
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
