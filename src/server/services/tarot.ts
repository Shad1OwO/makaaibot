import { tarotSettings } from "../config.js";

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

