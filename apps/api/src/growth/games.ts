/**
 * Sipariş sonrası oyunlar: oyun motoru (saf fonksiyonlar). Cevaplar ve oyunun
 * gizli durumu OrderGame.word / OrderGame.data'da, yalnızca sunucuda tutulur.
 */
import {
  GAME_MAX_ATTEMPTS,
  GAME_RULES,
  GAME_TYPES,
  MATH_MIN_CORRECT,
  MATH_QUESTION_COUNT,
  MEMORY_MAX_MOVES,
  MEMORY_PAIRS,
  NUMBER_MAX,
  NUMBER_MAX_GUESSES,
  QUIZ_MIN_CORRECT,
  QUIZ_QUESTION_COUNT,
  type GameMoveRequest,
  type GameStateDto,
  type GameType,
} from '@uff/shared';
import { createHash } from 'node:crypto';
import { GAME_WORDS, normalizeGuess, scramble } from './words.js';

export type Rand = () => number;

/** Oyun kimliğinden türetilen sabit rastgele sayılar (harf sırası her açılışta aynı kalsın) */
export function seeded(seed: string): Rand {
  let state = createHash('sha256').update(seed).digest().readUInt32LE(0) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 1_000_000) / 1_000_000;
  };
}

const pick = <T>(list: readonly T[], rand: Rand): T => list[Math.floor(rand() * list.length)]!;

function shuffle<T>(list: readonly T[], rand: Rand): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

// ---------- İçerik ----------

export const EMOJI_RIDDLES: { emojis: string; word: string; hint: string }[] = [
  { emojis: '🐟🍞', word: 'BALIKEKMEK', hint: 'Eminönü klasiği' },
  { emojis: '🍚🫘', word: 'KURUFASULYE', hint: 'Yanında pilavla' },
  { emojis: '🥟🧄🥛', word: 'MANTI', hint: 'Sarımsaklı yoğurtla' },
  { emojis: '🍆🥩', word: 'KARNIYARIK', hint: 'Patlıcanın içi kıymalı' },
  { emojis: '🧀🍯', word: 'KÜNEFE', hint: 'Hatay tatlısı' },
  { emojis: '🥖🧀🥚', word: 'PİDE', hint: 'Kaşarlı yumurtalı' },
  { emojis: '🍖🔥🌯', word: 'DÜRÜM', hint: 'Lavaşa sarılır' },
  { emojis: '🥛🍚🔥', word: 'SÜTLAÇ', hint: 'Fırında üstü kızarır' },
  { emojis: '🍋🌿🫓', word: 'LAHMACUN', hint: 'Limon sıkıp maydanozla dürülür' },
  { emojis: '🍅🥒🧅', word: 'ÇOBANSALATA', hint: 'Domates, salatalık, soğan' },
  { emojis: '🥔🧀🌽', word: 'KUMPİR', hint: 'Ortaköy\'de meşhur' },
  { emojis: '🍫🍪', word: 'KURABİYE', hint: 'Çayın yanına tatlı' },
  { emojis: '🥩🍅🧈🥛', word: 'İSKENDER', hint: 'Bursa\'nın meşhuru' },
  { emojis: '🐔🍚', word: 'TAVUKPİLAV', hint: 'Seyyar arabalarda' },
  { emojis: '🍯🥜🫓', word: 'BAKLAVA', hint: 'Antep fıstıklı' },
  { emojis: '🧅🍅🥚', word: 'MENEMEN', hint: 'Soğanlı mı soğansız mı?' },
];

export const QUIZ_BANK: { text: string; options: string[]; answer: number }[] = [
  { text: 'İskender kebap hangi şehirle özdeşleşmiştir?', options: ['Adana', 'Bursa', 'Konya', 'İzmir'], answer: 1 },
  { text: 'Künefe en çok hangi şehrimizle anılır?', options: ['Hatay', 'Trabzon', 'Edirne', 'Van'], answer: 0 },
  { text: 'Isparta en çok hangi çiçeğiyle ünlüdür?', options: ['Lale', 'Gül', 'Papatya', 'Orkide'], answer: 1 },
  { text: 'Mantı genellikle hangi sosla servis edilir?', options: ['Sarımsaklı yoğurt', 'Bal', 'Ketçap', 'Tahin'], answer: 0 },
  { text: 'Baklavada en çok hangi kuruyemiş kullanılır?', options: ['Badem', 'Fındık', 'Antep fıstığı', 'Ceviz'], answer: 2 },
  { text: 'Ayran hangi iki ana malzemeyle yapılır?', options: ['Süt ve şeker', 'Yoğurt ve su', 'Peynir ve su', 'Kefir ve tuz'], answer: 1 },
  { text: 'Lahmacunun üzerine genellikle ne sıkılır?', options: ['Portakal', 'Limon', 'Nar', 'Greyfurt'], answer: 1 },
  { text: 'Pide hamuru nerede pişer?', options: ['Tavada', 'Fırında', 'Haşlanarak', 'Mangalda'], answer: 1 },
  { text: 'Adana kebabın Urfa kebabından farkı nedir?', options: ['Acılı olması', 'Tavuktan yapılması', 'Haşlanması', 'Tatlı olması'], answer: 0 },
  { text: 'Simit üzerinde ne bulunur?', options: ['Haşhaş', 'Susam', 'Çörekotu', 'Tuz'], answer: 1 },
  { text: 'Hangisi bir çorba çeşidi değildir?', options: ['Ezogelin', 'Tarhana', 'Mercimek', 'Sütlaç'], answer: 3 },
  { text: 'Türk kahvesinin yanında geleneksel olarak ne ikram edilir?', options: ['Lokum ve su', 'Simit', 'Ayran', 'Börek'], answer: 0 },
  { text: 'Gözleme nerede pişirilir?', options: ['Sacda', 'Fırında', 'Buharda', 'Kazanda'], answer: 0 },
  { text: 'Hangisi bir hamur tatlısıdır?', options: ['Sütlaç', 'Kazandibi', 'Tulumba', 'Muhallebi'], answer: 2 },
  { text: 'Cağ kebabı hangi şehrin yemeğidir?', options: ['Erzurum', 'Mersin', 'Muğla', 'Kars'], answer: 0 },
  { text: 'Tantuni hangi şehrimizle meşhurdur?', options: ['Mersin', 'Rize', 'Sivas', 'Bolu'], answer: 0 },
  { text: 'Kokoreç neyle sarılarak pişirilir?', options: ['Bağırsak', 'Lavaş', 'Asma yaprağı', 'Yufka'], answer: 0 },
  { text: 'Hangisi zeytinyağlı bir yemektir?', options: ['İskender', 'Yaprak sarma', 'Kokoreç', 'Tantuni'], answer: 1 },
  { text: 'Şalgam suyunun rengi nedir?', options: ['Yeşil', 'Mor', 'Sarı', 'Beyaz'], answer: 1 },
  { text: 'Isparta\'nın meşhur kebabı hangisidir?', options: ['Kuyu kebabı', 'Testi kebabı', 'Tokat kebabı', 'Ali Nazik'], answer: 0 },
];

const MEMORY_FACES = ['🍕', '🍔', '🌯', '🥙', '🍟', '🍩', '🍦', '🥗', '🍜', '🧁', '🍉', '🥟'];

// ---------- Gizli durum ----------

type QuizData = { qs: { text: string; options: string[]; answer: number }[]; answers?: number[] };
type MathData = { qs: { text: string; answer: number }[]; answers?: number[] };
type NumberData = { secret: number; guesses: { value: number; result: 'UP' | 'DOWN' | 'CORRECT' }[] };
type MemoryData = {
  deck: string[];
  matched: number[];
  moves: number;
  /** Açılmış ilk kart (ikinci kart seçilince hamle tamamlanır) */
  pending?: number | null;
  lastFlip?: { indexes: [number, number]; faces: [string, string]; match: boolean };
};
type EmojiData = { emojis: string; hint: string };

export interface GameRow {
  id: string;
  type: string;
  word: string;
  data: unknown;
  attempts: number;
  won: boolean | null;
  startedAt: Date;
  finishedAt: Date | null;
}

export const gameType = (g: Pick<GameRow, 'type'>): GameType =>
  (GAME_TYPES as readonly string[]).includes(g.type) ? (g.type as GameType) : 'WORD';

export const timeLimit = (g: Pick<GameRow, 'type'>) => GAME_RULES[gameType(g)].seconds;

/** Rastgele oyun tipi; mümkünse müşterinin son oynadığı tiplerden farklı */
export function randomGameType(recent: string[], rand: Rand = Math.random): GameType {
  const fresh = GAME_TYPES.filter((t) => !recent.includes(t));
  return pick(fresh.length ? fresh : GAME_TYPES, rand);
}

function mathQuestion(rand: Rand): { text: string; answer: number } {
  const n = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  switch (Math.floor(rand() * 3)) {
    case 0: {
      const a = n(12, 89);
      const b = n(11, 79);
      return { text: `${a} + ${b}`, answer: a + b };
    }
    case 1: {
      const a = n(40, 99);
      const b = n(11, a - 5);
      return { text: `${a} − ${b}`, answer: a - b };
    }
    default: {
      const a = n(3, 12);
      const b = n(3, 9);
      return { text: `${a} × ${b}`, answer: a * b };
    }
  }
}

/** Yeni oyunun cevabı ve gizli durumu */
export function newGame(type: GameType, rand: Rand = Math.random): { word: string; data: unknown } {
  switch (type) {
    case 'WORD':
      return { word: pick(GAME_WORDS, rand).word, data: null };
    case 'EMOJI': {
      const r = pick(EMOJI_RIDDLES, rand);
      return { word: r.word, data: { emojis: r.emojis, hint: r.hint } satisfies EmojiData };
    }
    case 'QUIZ': {
      const qs = shuffle(QUIZ_BANK, rand)
        .slice(0, QUIZ_QUESTION_COUNT)
        .map((q) => {
          // Seçeneklerin yeri de karışsın
          const order = shuffle(
            q.options.map((_, i) => i),
            rand,
          );
          return { text: q.text, options: order.map((i) => q.options[i]!), answer: order.indexOf(q.answer) };
        });
      return { word: '', data: { qs } satisfies QuizData };
    }
    case 'MATH':
      return {
        word: '',
        data: { qs: Array.from({ length: MATH_QUESTION_COUNT }, () => mathQuestion(rand)) } satisfies MathData,
      };
    case 'NUMBER':
      return { word: '', data: { secret: 1 + Math.floor(rand() * NUMBER_MAX), guesses: [] } satisfies NumberData };
    case 'MEMORY': {
      const faces = shuffle(MEMORY_FACES, rand).slice(0, MEMORY_PAIRS);
      return { word: '', data: { deck: shuffle([...faces, ...faces], rand), matched: [], moves: 0 } satisfies MemoryData };
    }
  }
}

/** Müşteriye gösterilecek durum (cevaplar yalnızca bitince) */
export function gameView(g: GameRow, now = Date.now()): GameStateDto {
  const type = gameType(g);
  const finished = g.won !== null;
  const base: GameStateDto = {
    status: finished ? (g.won ? 'WON' : 'LOST') : 'PLAYING',
    type,
  };
  if (!finished) {
    base.secondsLeft = Math.max(0, timeLimit(g) - Math.floor((now - g.startedAt.getTime()) / 1000));
  }
  switch (type) {
    case 'WORD': {
      if (finished) return { ...base, answer: g.word };
      return {
        ...base,
        letters: scramble(g.word, seeded(g.id)),
        hint: GAME_WORDS.find((w) => w.word === g.word)?.hint,
        length: g.word.length,
        attemptsLeft: GAME_MAX_ATTEMPTS - g.attempts,
      };
    }
    case 'EMOJI': {
      const d = g.data as EmojiData;
      if (finished) return { ...base, emojis: d.emojis, answer: g.word };
      return {
        ...base,
        emojis: d.emojis,
        hint: d.hint,
        length: g.word.length,
        letters: scramble(g.word, seeded(g.id)),
        attemptsLeft: GAME_MAX_ATTEMPTS - g.attempts,
      };
    }
    case 'QUIZ': {
      const d = g.data as QuizData;
      const questions = d.qs.map((q) => ({ text: q.text, options: q.options }));
      if (!finished) return { ...base, questions };
      const results = d.qs.map((q, i) => d.answers?.[i] === q.answer);
      return {
        ...base,
        questions,
        results,
        answer: d.qs.map((q) => q.options[q.answer]).join(' · '),
      };
    }
    case 'MATH': {
      const d = g.data as MathData;
      const questions = d.qs.map((q) => ({ text: q.text }));
      if (!finished) return { ...base, questions };
      return {
        ...base,
        questions,
        results: d.qs.map((q, i) => d.answers?.[i] === q.answer),
        answer: d.qs.map((q) => `${q.text} = ${q.answer}`).join(' · '),
      };
    }
    case 'NUMBER': {
      const d = g.data as NumberData;
      return {
        ...base,
        guesses: d.guesses,
        min: 1,
        max: NUMBER_MAX,
        attemptsLeft: NUMBER_MAX_GUESSES - d.guesses.length,
        ...(finished ? { answer: String(d.secret) } : {}),
      };
    }
    case 'MEMORY': {
      const d = g.data as MemoryData;
      return {
        ...base,
        cards: d.deck.map((f, i) =>
          finished || d.matched.includes(i) || d.pending === i ? f : null,
        ),
        movesLeft: MEMORY_MAX_MOVES - d.moves,
        ...(d.lastFlip ? { lastFlip: d.lastFlip } : {}),
        ...(finished ? { answer: `${d.matched.length / 2}/${MEMORY_PAIRS} çift` } : {}),
      };
    }
  }
}

export interface MoveResult {
  data: unknown;
  attempts: number;
  /** null: oyun sürüyor */
  won: boolean | null;
  message?: string;
}

export class GameMoveError extends Error {}

/** Bir hamleyi işler; geçersiz hamlede GameMoveError */
export function applyMove(g: GameRow, move: GameMoveRequest): MoveResult {
  const type = gameType(g);
  switch (type) {
    case 'WORD':
    case 'EMOJI': {
      if (!move.guess?.trim()) throw new GameMoveError('Tahminini yaz');
      const correct = normalizeGuess(move.guess) === g.word;
      const attempts = g.attempts + 1;
      const done = correct || attempts >= GAME_MAX_ATTEMPTS;
      return {
        data: g.data,
        attempts,
        won: done ? correct : null,
        message: done ? undefined : 'Olmadı, bir daha dene!',
      };
    }
    case 'QUIZ':
    case 'MATH': {
      const d = g.data as QuizData | MathData;
      const answers = move.answers;
      if (!answers || answers.length !== d.qs.length || answers.some((a) => !Number.isFinite(a)))
        throw new GameMoveError('Bütün soruları cevapla');
      const correct = d.qs.filter((q, i) => answers[i] === q.answer).length;
      const need = type === 'QUIZ' ? QUIZ_MIN_CORRECT : MATH_MIN_CORRECT;
      return { data: { ...d, answers }, attempts: 1, won: correct >= need };
    }
    case 'NUMBER': {
      const d = g.data as NumberData;
      const n = move.number;
      if (!Number.isInteger(n) || n! < 1 || n! > NUMBER_MAX)
        throw new GameMoveError(`1 ile ${NUMBER_MAX} arasında bir sayı yaz`);
      const result = n === d.secret ? 'CORRECT' : n! < d.secret ? 'UP' : 'DOWN';
      const guesses = [...d.guesses, { value: n!, result } as const];
      const done = result === 'CORRECT' || guesses.length >= NUMBER_MAX_GUESSES;
      return {
        data: { ...d, guesses },
        attempts: guesses.length,
        won: done ? result === 'CORRECT' : null,
        message: done ? undefined : result === 'UP' ? `Daha büyük bir sayı ⬆️` : `Daha küçük bir sayı ⬇️`,
      };
    }
    case 'MEMORY': {
      const d = g.data as MemoryData;
      const valid = (i: unknown): i is number =>
        Number.isInteger(i) && (i as number) >= 0 && (i as number) < d.deck.length && !d.matched.includes(i as number);
      const flip = move.flip ?? [];
      // Tek kart: ilk kart açılır, hamle ikinci kartla tamamlanır
      if (flip.length === 1 && (d.pending === undefined || d.pending === null)) {
        if (!valid(flip[0])) throw new GameMoveError('Kapalı bir kart seç');
        const { lastFlip: _l, ...rest } = d;
        return { data: { ...rest, pending: flip[0] } satisfies MemoryData, attempts: g.attempts, won: null };
      }
      const [a, b] = flip.length === 1 ? [d.pending!, flip[0]] : flip;
      if (!valid(a) || !valid(b) || a === b) throw new GameMoveError('Kapalı iki farklı kart seç');
      const match = d.deck[a] === d.deck[b];
      const matched = match ? [...d.matched, a, b] : d.matched;
      const moves = d.moves + 1;
      const allFound = matched.length === d.deck.length;
      const done = allFound || moves >= MEMORY_MAX_MOVES;
      return {
        data: {
          ...d,
          pending: null,
          matched,
          moves,
          lastFlip: { indexes: [a, b], faces: [d.deck[a]!, d.deck[b]!], match },
        } satisfies MemoryData,
        attempts: moves,
        won: done ? allFound : null,
      };
    }
  }
}
