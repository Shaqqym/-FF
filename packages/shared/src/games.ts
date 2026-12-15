/**
 * Sipariş sonrası oyunlar. Her teslim edilen siparişte 1 oyun hakkı açılır;
 * hangi oyunun geleceğini sunucu rastgele seçer. Kazanınca GAME_WIN_POINTS
 * ÜFFpara. Cevaplar oyun bitene kadar sunucudan hiç çıkmaz.
 */

export type GameType = 'WORD' | 'EMOJI' | 'QUIZ' | 'MATH' | 'NUMBER' | 'MEMORY';

export const GAME_TYPES: readonly GameType[] = ['WORD', 'EMOJI', 'QUIZ', 'MATH', 'NUMBER', 'MEMORY'];

export interface GameRules {
  title: string;
  icon: string;
  /** Oyuna başlamadan gösterilen kısa açıklama */
  intro: string;
  seconds: number;
}

export const GAME_RULES: Record<GameType, GameRules> = {
  WORD: {
    title: 'Kelime bulmaca',
    icon: '🔤',
    intro: 'Karışık harflerden yemeğin adını bul. 3 tahmin hakkın var.',
    seconds: 90,
  },
  EMOJI: {
    title: 'Emoji bilmece',
    icon: '😋',
    intro: 'Emojilerin anlattığı yemeği bul. 3 tahmin hakkın var.',
    seconds: 90,
  },
  QUIZ: {
    title: 'Lezzet bilgi yarışması',
    icon: '🧠',
    intro: '3 soruluk mutfak bilgi yarışması. En az 2 doğru yeter.',
    seconds: 60,
  },
  MATH: {
    title: 'Hızlı hesap',
    icon: '➗',
    intro: '5 kısa işlem. En az 4 doğru yap.',
    seconds: 60,
  },
  NUMBER: {
    title: 'Sayı avı',
    icon: '🎯',
    intro: '1 ile 100 arasında bir sayı tuttuk. 6 tahminde bul; her tahminde yukarı mı aşağı mı söyleriz.',
    seconds: 90,
  },
  MEMORY: {
    title: 'Hafıza kartları',
    icon: '🃏',
    intro: '12 kartın içindeki 6 çifti eşleştir. En fazla 14 hamle.',
    seconds: 75,
  },
};

export const QUIZ_QUESTION_COUNT = 3;
export const QUIZ_MIN_CORRECT = 2;
export const MATH_QUESTION_COUNT = 5;
export const MATH_MIN_CORRECT = 4;
export const NUMBER_MAX = 100;
export const NUMBER_MAX_GUESSES = 6;
export const MEMORY_PAIRS = 6;
export const MEMORY_MAX_MOVES = 14;

/** Oyunun durumu (cevaplar yalnızca oyun bitince gelir) */
export interface GameStateDto {
  status: 'AVAILABLE' | 'PLAYING' | 'WON' | 'LOST' | 'UNAVAILABLE';
  /** Oyun başlayınca (eski sürümde yok: WORD) */
  type?: GameType;
  secondsLeft?: number;
  attemptsLeft?: number;
  /** Bittiyse doğru cevap ("LAHMACUN", "42" gibi) */
  answer?: string;
  pointsAwarded?: number;
  message?: string;

  /** WORD: karışık harfler; EMOJI: ipucu olarak harf sayısı */
  letters?: string[];
  hint?: string;
  length?: number;
  /** EMOJI */
  emojis?: string;

  /** QUIZ / MATH: sorular (seçenekli ya da sayı cevaplı) */
  questions?: { text: string; options?: string[] }[];
  /** QUIZ / MATH bitince: hangi sorular doğruydu */
  results?: boolean[];

  /** NUMBER: önceki tahminler */
  guesses?: { value: number; result: 'UP' | 'DOWN' | 'CORRECT' }[];
  min?: number;
  max?: number;

  /** MEMORY: açılmış (eşleşmiş) kartlar, kapalılar null */
  cards?: (string | null)[];
  movesLeft?: number;
  /** MEMORY: son hamlede açılan iki kart */
  lastFlip?: { indexes: [number, number]; faces: [string, string]; match: boolean };
}

/**
 * Oyun hamlesi. Oyuna göre biri dolu:
 * - WORD / EMOJI: guess
 * - QUIZ: answers (seçenek sırası), MATH: answers (sayılar)
 * - NUMBER: number
 * - MEMORY: flip: önce [ilk kart] (açılır), sonra [ikinci kart] ile hamle
 *   tamamlanır; [i, j] tek seferde de gönderilebilir
 */
export interface GameMoveRequest {
  guess?: string;
  answers?: number[];
  number?: number;
  flip?: number[];
}
