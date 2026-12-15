import { GAME_TYPES, MEMORY_MAX_MOVES, NUMBER_MAX_GUESSES } from '@uff/shared';
import { applyMove, gameView, newGame, randomGameType, seeded, type GameRow } from './games.js';

const row = (type: string, seed = 'x'): GameRow => {
  const g = newGame(type as never, seeded(seed));
  return { id: seed, type, word: g.word, data: g.data, attempts: 0, won: null, startedAt: new Date(), finishedAt: null };
};

describe('oyunlar', () => {
  it('oynarken cevap gönderilmez', () => {
    for (const t of GAME_TYPES) {
      const view = JSON.stringify(gameView(row(t)));
      expect(view).not.toContain('"answer"');
      expect(view).not.toContain('secret');
      expect(view).not.toContain('deck');
    }
  });

  it('rastgele tip son oynananlardan farklı seçilir', () => {
    for (let i = 0; i < 20; i++) {
      expect(['QUIZ', 'MATH', 'NUMBER']).toContain(
        randomGameType(['WORD', 'EMOJI', 'MEMORY'], seeded(`r${i}`)),
      );
    }
  });

  it('sayı avı: yanlış tahminlerde yön söyler, hak bitince kaybedilir', () => {
    let g = row('NUMBER');
    const secret = (g.data as { secret: number }).secret;
    const wrong = secret === 1 ? 2 : 1;
    for (let i = 0; i < NUMBER_MAX_GUESSES; i++) {
      const r = applyMove(g, { number: wrong });
      g = { ...g, data: r.data, attempts: r.attempts, won: r.won };
      if (i < NUMBER_MAX_GUESSES - 1) expect(r.message).toBe(wrong < secret ? 'Daha büyük bir sayı ⬆️' : 'Daha küçük bir sayı ⬇️');
    }
    expect(g.won).toBe(false);
    expect(gameView(g).answer).toBe(String(secret));
  });

  it('hafıza: hamle hakkı bitince kaybedilir, eşleşen kartlar açık kalır', () => {
    let g = row('MEMORY');
    const deck = (g.data as { deck: string[] }).deck;
    const j = deck.findIndex((f, k) => k > 0 && f === deck[0]);
    let r = applyMove(g, { flip: [0, j] });
    expect(r.won).toBeNull();
    g = { ...g, data: r.data, attempts: r.attempts };
    expect(gameView(g).cards?.[0]).toBe(deck[0]);
    expect(() => applyMove(g, { flip: [0, 1] })).toThrow();
    const a = deck.findIndex((_, k) => k !== 0 && k !== j);
    const b = deck.findIndex((f, k) => k !== a && k !== 0 && k !== j && f !== deck[a]);
    for (let m = 1; m < MEMORY_MAX_MOVES; m++) {
      r = applyMove(g, { flip: [a, b] });
      g = { ...g, data: r.data, attempts: r.attempts, won: r.won };
    }
    expect(g.won).toBe(false);
  });

  it('bilgi yarışması: 2 doğru yeter, 1 doğru yetmez', () => {
    const g = row('QUIZ');
    const qs = (g.data as { qs: { answer: number; options: string[] }[] }).qs;
    const right = qs.map((q) => q.answer);
    const wrong = qs.map((q) => (q.answer + 1) % q.options.length);
    expect(applyMove(g, { answers: [right[0]!, right[1]!, wrong[2]!] }).won).toBe(true);
    expect(applyMove(g, { answers: [right[0]!, wrong[1]!, wrong[2]!] }).won).toBe(false);
    expect(() => applyMove(g, { answers: [1] })).toThrow();
  });
});
