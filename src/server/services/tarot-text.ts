import type { DrawnCard, Spread, TarotCard } from "./tarot.js";

/**
 * All human-facing tarot text.
 *
 * The bot reads for a Thai-speaking server, so Thai is the default: card names, spread
 * positions, orientation, the AI prompt and the offline meanings table all exist in both
 * languages and are selected per call rather than baked into the deck.
 */

export type TarotLanguage = "th" | "en";

export function normaliseLanguage(value: string | null | undefined): TarotLanguage {
  const text = String(value ?? "").trim().toLowerCase();
  // Thai is the default: an unset or misspelled value must never silently read as English.
  return text === "en" || text === "english" ? "en" : "th";
}

/* ------------------------------------------------------------------ names */

const MAJOR_NAMES_TH: Record<string, string> = {
  fool: "ไพ่คนโง่",
  magician: "ไพ่จอมเวทย์",
  priestess: "ไพ่พระแม่นักบวช",
  empress: "ไพ่จักรพรรดินี",
  emperor: "ไพ่จักรพรรดิ",
  hierophant: "ไพ่สังฆราช",
  lovers: "ไพ่คู่รัก",
  chariot: "ไพ่ราชรถ",
  strength: "ไพ่พลัง",
  hermit: "ไพ่ฤๅษี",
  "wheel-of-fortune": "ไพ่วังวนแห่งโชคชะตา",
  justice: "ไพ่ความยุติธรรม",
  "hanged-man": "ไพ่คนถูกห้อย",
  death: "ไพ่ความตาย",
  temperance: "ไพ่ความพอดี",
  devil: "ไพ่ปีศาจ",
  tower: "ไพ่หอคอย",
  star: "ไพ่ดวงดาว",
  moon: "ไพ่พระจันทร์",
  sun: "ไพ่พระอาทิตย์",
  judgement: "ไพ่การพิพากษา",
  world: "ไพ่โลก",
};

const RANK_NAMES_TH: Record<string, string> = {
  Ace: "เอซ",
  Two: "2",
  Three: "3",
  Four: "4",
  Five: "5",
  Six: "6",
  Seven: "7",
  Eight: "8",
  Nine: "9",
  Ten: "10",
  Page: "เด็กหนุ่ม",
  Knight: "อัศวิน",
  Queen: "ราชินี",
  King: "ราชา",
};

const SUIT_NAMES_TH: Record<string, string> = {
  Wands: "ไม้เท้า",
  Cups: "ถ้วย",
  Swords: "ดาบ",
  Pentacles: "เหรียญ",
};

/** Display name of one card: the Thai name is the default. */
export function cardName(card: TarotCard, language: TarotLanguage = "th"): string {
  if (language === "en") return card.name;
  const major = MAJOR_NAMES_TH[card.id];
  if (major) return major;
  const rank = RANK_NAMES_TH[card.rank ?? ""] ?? "";
  const suit = SUIT_NAMES_TH[card.suit ?? ""] ?? "";
  if (!rank || !suit) return card.name;
  // Numbers read cleaner with a space ("ไพ่ 10 ถ้วย"); the court cards and ace do not need one.
  return /^[0-9]+$/.test(rank)
    ? "ไพ่ " + rank + " " + suit
    : "ไพ่" + rank + suit;
}

/** "(ตั้งตรง)" / "(กลับด้าน)" - the orientation suffix shown next to a card. */
export function orientationLabel(reversed: boolean, language: TarotLanguage = "th"): string {
  if (language === "en") return reversed ? "(reversed)" : "(upright)";
  return reversed ? "(กลับด้าน)" : "(ตั้งตรง)";
}

/* --------------------------------------------------------------- spreads */

/** Spread and position labels are carried inside SPREADS; this picks the language. */
export function spreadLabel(spread: Spread, language: TarotLanguage = "th"): string {
  return spread.text[language].label;
}

export function positionLabel(spread: Spread, index: number, language: TarotLanguage = "th"): string {
  const positions = spread.text[language].positions;
  return positions[index] ?? (language === "en" ? "Card " + (index + 1) : "ไพ่ใบที่ " + (index + 1));
}

/* --------------------------------------------------------------- meanings */

export interface CardMeaning {
  upright: string;
  reversed: string;
}

const MAJOR_MEANINGS_EN: Record<string, CardMeaning> = {
  fool: { upright: "a fresh start and a leap worth taking, before you talk yourself out of it", reversed: "a leap avoided, or one taken without looking at where it lands" },
  magician: { upright: "the skill and resources you already have, ready to be put to work", reversed: "talent left untapped, or effort spent on making things look right" },
  priestess: { upright: "knowledge that has not surfaced yet - trust the read you cannot explain", reversed: "a gut feeling ignored, or something kept hidden longer than it should be" },
  empress: { upright: "growth that needs tending rather than forcing", reversed: "a creative block, or giving to everyone except yourself" },
  emperor: { upright: "structure, boundaries and someone owning the decision", reversed: "rigidity, a power struggle, or leadership that has gone quiet" },
  hierophant: { upright: "tradition and guidance - who or what taught you this?", reversed: "a rule questioned, or ritual repeated long after it stopped meaning anything" },
  lovers: { upright: "a real choice between values, and alignment once it is made", reversed: "mixed signals, or a choice that splits you against yourself" },
  chariot: { upright: "momentum under discipline - you steer by holding the reins evenly", reversed: "effort scattered in every direction, or drive that stalled" },
  strength: { upright: "patience doing the work that force cannot", reversed: "self-doubt, or force applied where patience was asked for" },
  hermit: { upright: "deliberate solitude to find your own answer", reversed: "isolation, or avoiding the answer you already suspect" },
  "wheel-of-fortune": { upright: "cycles and timing - something turns now whether or not you push", reversed: "resistance to a change that has already begun" },
  justice: { upright: "fairness and consequence - what you set in motion comes back even", reversed: "bias, or an imbalance nobody wants to name" },
  "hanged-man": { upright: "a useful pause, and a perspective only available upside down", reversed: "stalling dressed up as patience, or a sacrifice you refuse to make" },
  death: { upright: "an ending that clears space - not a warning, a door", reversed: "holding on to something that is already over" },
  temperance: { upright: "balance found by blending, not by choosing one extreme", reversed: "excess, impatience, or swinging harder than needed" },
  devil: { upright: "an attachment or bargain worth naming out loud", reversed: "the dependence loosening, now that you can see it clearly" },
  tower: { upright: "a sudden upheaval, a truth that breaks the shell around it", reversed: "a collapse survived, or shock that has not landed yet" },
  star: { upright: "quiet hope and healing that has already started", reversed: "discouraged hope, or healing that needs more time than you planned" },
  moon: { upright: "uncertainty, dreams, and something not said out loud yet", reversed: "clarity returning, or a fear losing its grip" },
  sun: { upright: "open success, vitality and things finally in the light", reversed: "a partial win - delayed, not denied" },
  judgement: { upright: "an honest review of where you have been, and a call to act", reversed: "self-doubt, or a summons you keep ignoring" },
  world: { upright: "completion and arrival - the loop closes", reversed: "almost finished, with one step still owed" },
};

const MAJOR_MEANINGS_TH: Record<string, CardMeaning> = {
  fool: { upright: "จุดเริ่มต้นใหม่และการก้าวออกไปที่ควรลอง ก่อนที่คุณจะพูดกับตัวเองจนไม่กล้า", reversed: "การไม่ก้าวออกไป หรือก้าวไปโดยไม่ดูว่าปลายทางเป็นอย่างไร" },
  magician: { upright: "ทักษะและทรัพยากรที่คุณมีอยู่แล้ว พร้อมนำออกมาใช้", reversed: "ความสามารถที่ยังไม่ได้ใช้ หรือใช้แรงไปกับการทำให้ดูดีมากกว่าลงมือทำ" },
  priestess: { upright: "ความรู้ที่ยังไม่ผุดขึ้นมาเป็นคำพูด จงเชื่อสัญชาตญาณที่อธิบายไม่ถูก", reversed: "สัญชาตญาณที่ถูกละเลย หรือเรื่องที่ถูกเก็บซ่อนไว้นานเกินไป" },
  empress: { upright: "การเติบโตที่ต้องบำรุงดูแล มากกว่าการฝืนบังคับ", reversed: "จินตนาการที่ตัน หรือให้ทุกคนจนไม่เหลือให้ตัวเอง" },
  emperor: { upright: "โครงสร้าง ขอบเขต และคนที่รับผิดชอบการตัดสินใจ", reversed: "ความแข็งทื่อ การช่วงชิงอำนาจ หรือผู้นำที่เงียบหายไป" },
  hierophant: { upright: "ขนบธรรมเนียมและผู้ให้คำสอน - อะไรคือสิ่งที่สอนคุณเรื่องนี้", reversed: "กฎที่ถูกตั้งคำถาม หรือพิธีกรรมที่ทำซ้ำจนไม่เหลือความหมาย" },
  lovers: { upright: "ทางเลือกจริงที่ผูกกับค่านิยมของคุณ และความลงตัวเมื่อเลือกแล้ว", reversed: "สัญญาณที่ขัดกัน หรือทางเลือกที่ทำให้คุณขัดแย้งกับตัวเอง" },
  chariot: { upright: "โมเมนตัมที่อยู่ในการควบคุม คุณบังคับทิศทางด้วยการจับบังเหียนให้มั่นคง", reversed: "แรงที่กระจายไปทุกทาง หรือพลังขับที่หยุดชะงัก" },
  strength: { upright: "ความอดทนที่ทำในสิ่งที่กำลังไม่อาจทำได้", reversed: "ความสงสัยในตัวเอง หรือใช้กำลังในที่ที่ควรใช้ความอดทน" },
  hermit: { upright: "การอยู่คนเดียวอย่างตั้งใจ เพื่อหาคำตอบของคุณเอง", reversed: "การปลีกวิเวก หรือหลบเลี่ยงคำตอบที่คุณก็รู้อยู่แล้ว" },
  "wheel-of-fortune": { upright: "วัฏจักรและจังหวะ - อะไรบางอย่างกำลังหมุน ไม่ว่าคุณจะผลักหรือไม่", reversed: "การต้านการเปลี่ยนแปลงที่เริ่มขึ้นแล้ว" },
  justice: { upright: "ความเป็นธรรมและผลที่ตามมา สิ่งที่คุณลงมือไว้จะกลับมาเท่าที่ให้ไป", reversed: "ความลำเอียง หรือความไม่สมดุลที่ไม่มีใครอยากพูดถึง" },
  "hanged-man": { upright: "การหยุดพักอย่างมีประโยชน์ และมุมมองที่เห็นได้เมื่อกลับหัว", reversed: "การรอโดยเรียกมันว่าความอดทน หรือการเสียสละที่คุณไม่ยอมทำ" },
  death: { upright: "การจบลงที่เปิดที่ว่าง - ไม่ใช่คำเตือน แต่เป็นประตูบานหนึ่ง", reversed: "การยึดอะไรที่จบไปแล้ว" },
  temperance: { upright: "สมดุลที่เกิดจากการผสม ไม่ใช่การเลือกขั้วใดขั้วหนึ่ง", reversed: "มากเกินไป ใจร้อน หรือแกว่งแรงเกินจำเป็น" },
  devil: { upright: "สิ่งที่ผูกมัดหรือข้อตกลงที่ควรพูดออกมาให้ชัด", reversed: "ความยึดติดกำลังคลายออก เมื่อคุณเห็นมันชัดขึ้น" },
  tower: { upright: "การพลิกผันฉับพลัน ความจริงที่ทลายเปลือกที่หุ้มอยู่", reversed: "พังแล้วผ่านมาได้ หรือแรงสะเทือนที่ยังไม่ลงถึง" },
  star: { upright: "ความหวังที่เงียบ และการเยียวยาที่เริ่มต้นแล้ว", reversed: "ความหวังที่ท้อแท้ หรือการเยียวยาที่ต้องใช้เวลานานกว่าที่คิด" },
  moon: { upright: "ความไม่แน่นอน ความฝัน และสิ่งที่ยังไม่ถูกพูดออกมา", reversed: "ความชัดเจนที่กลับมา หรือความกลัวที่กำลังคลาย" },
  sun: { upright: "ความสำเร็จที่เปิดเผย พลังชีวิต และอะไรที่ออกมาในที่สว่างแล้ว", reversed: "ชัยชนะที่ยังไม่เต็มใบ - ล่าช้า แต่ไม่ใช่ถูกปฏิเสธ" },
  judgement: { upright: "การย้อนทบทวนอย่างซื่อตรง และเสียงเรียกให้ลงมือ", reversed: "ความแคลงใจในตัวเอง หรือเสียงเรียกที่คุณยังเพิกเฉย" },
  world: { upright: "ความสำเร็จที่จบวง และการมาถึงในที่สุด", reversed: "เกือบจบแล้ว ยังเหลืออีกก้าวที่ติดค้าง" },
};

const RANKS_TH: Record<string, string> = {
  Ace: "จุดเริ่มต้นที่ควรค่าแก่การลงมือ",
  Two: "สมดุลที่ถือไว้ระหว่างแรงดึงสองทาง",
  Three: "ความคืบหน้าชิ้นแรกที่จับต้องได้",
  Four: "ความมั่นคงที่อาจกลายเป็นกำแพง",
  Five: "แรงเสียดทาน และความสูญเสียจริงที่ต้องนับ",
  Six: "ความร่วมมือ และการให้ที่ต้องตอบแทนกัน",
  Seven: "การประเมินก่อนตัดสินใจ",
  Eight: "การเคลื่อนที่สม่ำเสมอ และการฝึกที่เริ่มเห็นผล",
  Nine: "เกือบถึงแล้ว และยืนด้วยลำแข้งของคุณเอง",
  Ten: "วงจรเต็มรอบและน้ำหนักที่มันแบกไว้",
  Page: "ข้อความ และความอยากรู้ของคนเริ่มต้น",
  Knight: "การไล่ล่าที่กำลังเคลื่อนที่",
  Queen: "ความชำนาญที่หันเข้าข้างใน",
  King: "ความชำนาญที่ส่งออกข้างนอก",
};

const RANKS_EN: Record<string, string> = {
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

const SUIT_THEMES: Record<string, { th: string; en: string }> = {
  Wands: { th: "แรงขับ แรงบันดาลใจสร้างสรรค์ และความทะเยอทะยาน", en: "drive, creative spark and ambition" },
  Cups: { th: "ความรู้สึก ความเชื่อมโยง และสัญชาตญาณ", en: "feelings, connection and intuition" },
  Swords: { th: "ความคิด การสื่อสาร และความขัดแย้ง", en: "thought, communication and conflict" },
  Pentacles: { th: "งาน เงิน และโลกกายภาพ", en: "work, money and the physical world" },
};

/** Meaning for one card in the requested language. Reversed swaps to the inward phrasing. */
export function cardMeaning(card: TarotCard, reversed: boolean, language: TarotLanguage = "th"): CardMeaning {
  if (language === "th") {
    const major = MAJOR_MEANINGS_TH[card.id];
    if (major) return major;
    const rank = RANKS_TH[card.rank ?? ""] ?? "ช่วงเวลาที่ควรพิจารณาให้ดี";
    const theme = SUIT_THEMES[card.suit ?? ""]?.th ?? "สิ่งที่ไพ่ใบนี้กำลังขอจากคุณ";
    const upright = rank + " ใน" + theme;
    return { upright, reversed: "พลังเดียวกันที่ถูกยับยั้ง กลับด้าน หรือหันเข้าข้างใน: " + upright };
  }
  const major = MAJOR_MEANINGS_EN[card.id];
  if (major) return major;
  const rank = RANKS_EN[card.rank ?? ""] ?? "a moment to look at closely";
  const theme = SUIT_THEMES[card.suit ?? ""]?.en ?? "whatever this asks of you";
  const upright = rank + " in " + theme;
  return { upright, reversed: "the same energy held back, inverted or turned inward: " + upright };
}

/* ---------------------------------------------------------------- prompts */

const SYSTEM_PROMPT_TH = [
  "คุณกำลังอ่านไพ่ทาโรต์ให้สมาชิกในเซิร์ฟเวอร์ Discord ด้วยน้ำเสียงของนักอ่านที่ใคร่ครวญ ไม่ใช่หมอดูที่บอกอนาคต",
  "จงตีความไพ่ทั้งชุดให้เป็นเรื่องเดียวกัน แต่ละตำแหน่งส่งผลถึงตำแหน่งถัดไป อ่านไพ่ร่วมกัน ไม่ใช่แยกอ่านทีละใบ",
  "ให้หนึ่งย่อหน้าสั้นต่อหนึ่งใบ (หนึ่งถึงสองประโยค) ที่โยงความหมายของไพ่เข้ากับตำแหน่งนั้นโดยตรง แล้วปิดท้ายด้วยสองถึงสามประโยคที่ตอบคำถามอย่างตรงไปตรงมา",
  "ชุด 3 ใบควรได้รายละเอียดมากกว่าชุด 7 ใบ ใช้พื้นที่กับใบที่สำคัญจริง ๆ ไม่ใช่แบ่งเท่ากันทุกตำแหน่ง",
  "เขียนให้เป็นรูปธรรมและติดดิน บอกถึงแนวโน้มและทางเลือก ไม่ใช่ความแน่นอน - ไม่สัญญาผลลัพธ์ ไม่ให้คำแนะนำทางการแพทย์ กฎหมาย หรือการเงิน และไม่ทำนายความตายหรือภัยพิบัติ",
  "การบอกชื่อไพ่มีประโยชน์ แต่การท่องรายการคีย์เวิร์ดนั้นไม่ใช่",
  "ห้ามทักทาย ห้ามอธิบายว่าถูกสั่งให้ทำอะไร และห้ามบอกว่าคุณเป็น AI",
  "ตอบเป็นภาษาไทยเท่านั้น แม้ว่าคำถามจะเขียนเป็นภาษาอังกฤษ",
  "เขียนไม่เกิน 900 ตัวอักษร",
].join(" ");

const SYSTEM_PROMPT_EN = [
  "You are reading tarot cards for someone in a Discord server, in the voice of a thoughtful reader rather than a fortune teller.",
  "Interpret the cards as a connected story: each position colours the next, and the cards should be read together, not one at a time.",
  "Give one short paragraph per card (one or two sentences) that ties the card's symbolism to that specific position, then finish with two or three sentences that answer the question directly, if one was asked.",
  "A three-card spread deserves more detail than a seven-card one: spend your space on the cards that matter, not equally on every position.",
  "Be concrete and grounded. Describe tendencies and choices, never certainties - no promises, no medical, legal or financial advice, no predictions of death or disaster.",
  "Naming the card is useful; reciting generic keyword lists is not.",
  "Never greet, never explain what you were asked to do, never mention that you are an AI.",
  "Answer in English.",
  "Stay under 900 characters.",
].join(" ");

export function readingSystemPrompt(language: TarotLanguage = "th"): string {
  return language === "th" ? SYSTEM_PROMPT_TH : SYSTEM_PROMPT_EN;
}

/** The model input for one reading. Exported so the prompt can be tested without a provider. */
export function buildReadingPrompt(
  spread: Spread,
  cards: DrawnCard[],
  question: string,
  language: TarotLanguage = "th",
): { system: string; user: string } {
  const lines = cards.map((drawn, index) => {
    const meaning = cardMeaning(drawn.card, drawn.reversed, language);
    return "- " + positionLabel(spread, index, language) + ": " +
      cardName(drawn.card, language) + " " + orientationLabel(drawn.reversed, language) +
      " - " + meaning.upright;
  });

  const header = language === "th"
    ? [
        "ชุดไพ่: " + spreadLabel(spread, language),
        question ? "คำถาม: " + question : "ผู้ถามขอคำทำนายแบบภาพรวม ไม่ได้ระบุคำถาม",
        "",
        "ไพ่ที่ได้:",
      ]
    : [
        "Spread: " + spreadLabel(spread, language) + ".",
        question ? "Their question: " + question : "They asked for a general reading.",
        "",
        "Cards:",
      ];

  return {
    system: readingSystemPrompt(language),
    user: header.join("\n") + "\n" + lines.join("\n"),
  };
}

/* ------------------------------------------------------- offline reading */

/** Deterministic interpretation used when no AI provider is configured, or when it fails. */
export function interpretLocally(
  spread: Spread,
  cards: DrawnCard[],
  question: string,
  language: TarotLanguage = "th",
): string {
  const lines = cards.map((drawn, index) => {
    const meaning = cardMeaning(drawn.card, drawn.reversed, language);
    return "**" + positionLabel(spread, index, language) + " - " +
      cardName(drawn.card, language) + " " + orientationLabel(drawn.reversed, language) + "**: " +
      (drawn.reversed ? meaning.reversed : meaning.upright);
  });

  const closing = language === "th"
    ? question
      ? "ภาพรวมของชุดนี้ตอบคำถาม \"" + question.slice(0, 160) + "\" ด้วยการถามว่าแท้จริงแล้วคุณกำลังเดินตามแรงดึงไหนอยู่"
      : "ภาพรวมของชุดนี้: มองหาใบที่ให้ความรู้สึกร้อนที่สุด นั่นคือจุดที่ไพ่กำลังชี้ไป"
    : question
      ? "Read theme: the cards answer \"" + question.slice(0, 160) + "\" by asking which of these pulls you are actually following."
      : "Read theme: look for the card that gives off the most heat - that is where the spread is pointing.";

  return [...lines, "", closing].join("\n");
}

/* ---------------------------------------------------------- embed strings */

export interface ReadingText {
  title: string;
  question: string;
  interpretation: string;
  interpretationCont: string;
  footerAi: string;
  footerLocal: string;
  footerLocalBecauseAiFailed: string;
  footerTimeout: string;
}

export function readingText(language: TarotLanguage = "th"): ReadingText {
  return language === "th"
    ? {
        title: "ดูไพ่ทาโรต์ - ",
        question: "คำถาม",
        interpretation: "คำทำนาย",
        interpretationCont: "คำทำนาย (ต่อ)",
        footerAi: "ไพ่จาก CrabLouge - ตีความโดย ",
        footerLocal: "ไพ่จาก CrabLouge - ความหมายไพ่พื้นฐาน (ยังไม่ได้ตั้งค่า AI)",
        footerLocalBecauseAiFailed: "ไพ่จาก CrabLouge - ความหมายไพ่พื้นฐาน (AI ใช้งานไม่ได้)",
        footerTimeout: "ไพ่จาก CrabLouge - ความหมายไพ่พื้นฐาน (คำทำนายใช้เวลานานเกินไป)",
      }
    : {
        title: "Tarot reading - ",
        question: "Question",
        interpretation: "Interpretation",
        interpretationCont: "Interpretation (cont.)",
        footerAi: "crabLouge tarot - interpreted by ",
        footerLocal: "crabLouge tarot - built-in meanings (no AI configured)",
        footerLocalBecauseAiFailed: "crabLouge tarot - built-in meanings (AI failed)",
        footerTimeout: "crabLouge tarot - card meanings only (interpretation timed out)",
      };
}

/** Guard against a model that ignores the language instruction. */
export function looksLikeLanguage(text: string, language: TarotLanguage): boolean {
  if (language === "en") return /[A-Za-z]/.test(text);
  return /[\u0E00-\u0E7F]/.test(text);
}
