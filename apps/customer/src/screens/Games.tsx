import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from '../Text';
import {
  GAME_RULES,
  GAME_WIN_POINTS,
  MIN_POINTS_TO_SPEND,
  NUMBER_MAX,
  POINTS_NAME,
  type GameMoveRequest,
  type GameStateDto,
} from '@uff/shared';
import { api } from '../api';
import { Button, useTicker } from '../components';
import { colors, ui } from '../theme';

/**
 * Teslimattan sonra 1 oyun hakkı: oyun rastgele gelir (kelime, emoji, bilgi
 * yarışması, hızlı hesap, sayı avı, hafıza). Kazanınca GAME_WIN_POINTS ÜFFpara.
 */
export function GameCard({ orderId, onWin }: { orderId: string; onWin?: () => void }) {
  const [state, setState] = useState<GameStateDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState(Date.now());
  const now = useTicker(state?.status === 'PLAYING');

  useEffect(() => {
    api
      .game(orderId)
      .then((s) => {
        setState(s);
        setStartedAt(Date.now());
      })
      .catch(() => undefined);
  }, [orderId]);

  const secondsLeft =
    state?.status === 'PLAYING'
      ? Math.max(0, (state.secondsLeft ?? 0) - Math.floor((now - startedAt) / 1000))
      : 0;

  // Süre bitince sunucudan sonucu al
  useEffect(() => {
    if (state?.status === 'PLAYING' && secondsLeft === 0)
      void api.game(orderId).then(setState, () => undefined);
  }, [secondsLeft, state?.status, orderId]);

  async function run(fn: () => Promise<GameStateDto>) {
    setBusy(true);
    setError(null);
    try {
      const s = await fn();
      setState(s);
      setStartedAt(Date.now());
      if (s.status === 'WON') onWin?.();
      return s;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  const move = (m: GameMoveRequest) => run(() => api.gameMove(orderId, m));

  if (!state || state.status === 'UNAVAILABLE') return null;
  const rules = state.type ? GAME_RULES[state.type] : null;

  return (
    <View style={[ui.card, { gap: 10, borderColor: '#f79009' }]}>
      <Text style={ui.h2}>
        {rules ? `${rules.icon} ${rules.title}` : '🎮 Sipariş oyunu'}
      </Text>
      {state.status === 'AVAILABLE' ? (
        <>
          <Text style={ui.muted}>
            Her siparişte 1 oyun hakkın var ve oyun sürpriz! Kelime bulmaca, emoji bilmece, bilgi
            yarışması, hızlı hesap, sayı avı ya da hafıza kartlarından biri çıkar. Kazanırsan{' '}
            {GAME_WIN_POINTS} {POINTS_NAME} puanlarına eklenir; {MIN_POINTS_TO_SPEND} {POINTS_NAME}{' '}
            olunca siparişinde kullanabilirsin.
          </Text>
          <Button label="🎲 Oyunu başlat" loading={busy} onPress={() => void run(() => api.startGame(orderId))} />
        </>
      ) : state.status === 'PLAYING' ? (
        <>
          {rules ? <Text style={ui.muted}>{rules.intro}</Text> : null}
          <Text style={{ fontWeight: '700', color: secondsLeft <= 10 ? colors.danger : colors.brand }}>
            ⏱ {secondsLeft} sn
            {state.attemptsLeft !== undefined ? ` · Kalan hak: ${state.attemptsLeft}` : ''}
            {state.movesLeft !== undefined ? ` · Kalan hamle: ${state.movesLeft}` : ''}
          </Text>
          <GameBoard state={state} busy={busy} onMove={move} disabled={secondsLeft === 0} />
          {state.message ? <Text style={ui.error}>{state.message}</Text> : null}
          {error ? <Text style={ui.error}>{error}</Text> : null}
        </>
      ) : (
        <GameResult state={state} />
      )}
    </View>
  );
}

function GameResult({ state }: { state: GameStateDto }) {
  const won = state.status === 'WON';
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontWeight: '800', fontSize: 16, color: won ? colors.success : colors.text }}>
        {won
          ? `🎉 Kazandın! Puanlarına ${state.pointsAwarded ?? GAME_WIN_POINTS} ${POINTS_NAME} eklendi.`
          : 'Bu sefer olmadı. Bir sonraki siparişte yeni bir oyun seni bekliyor!'}
      </Text>
      {state.emojis ? <Text style={{ fontSize: 28 }}>{state.emojis}</Text> : null}
      {state.results && state.questions ? (
        state.questions.map((q, i) => (
          <Text key={i} style={ui.muted}>
            {state.results![i] ? '✅' : '❌'} {q.text}
          </Text>
        ))
      ) : null}
      {state.answer ? <Text style={ui.muted}>Doğru cevap: {state.answer}</Text> : null}
    </View>
  );
}

function GameBoard({
  state,
  busy,
  disabled,
  onMove,
}: {
  state: GameStateDto;
  busy: boolean;
  disabled: boolean;
  onMove: (m: GameMoveRequest) => Promise<GameStateDto | null>;
}) {
  switch (state.type) {
    case 'QUIZ':
      return <QuizBoard state={state} busy={busy} disabled={disabled} onMove={onMove} />;
    case 'MATH':
      return <MathBoard state={state} busy={busy} disabled={disabled} onMove={onMove} />;
    case 'NUMBER':
      return <NumberBoard state={state} busy={busy} disabled={disabled} onMove={onMove} />;
    case 'MEMORY':
      return <MemoryBoard state={state} busy={busy} disabled={disabled} onMove={onMove} />;
    default:
      return <WordBoard state={state} busy={busy} disabled={disabled} onMove={onMove} />;
  }
}

type BoardProps = Parameters<typeof GameBoard>[0];

/** Kelime bulmaca ve emoji bilmece */
function WordBoard({ state, busy, disabled, onMove }: BoardProps) {
  const [guess, setGuess] = useState('');
  return (
    <>
      {state.emojis ? (
        <Text style={{ fontSize: 40, textAlign: 'center', letterSpacing: 4 }}>{state.emojis}</Text>
      ) : null}
      {state.hint ? <Text style={ui.muted}>İpucu: {state.hint}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {state.letters?.map((l, i) => (
          <Pressable
            key={i}
            onPress={() => setGuess((g) => g + l)}
            style={{
              width: 36,
              height: 40,
              borderRadius: 8,
              backgroundColor: colors.brandSoft,
              borderWidth: 1,
              borderColor: colors.brand,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.brand }}>{l}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput
          style={[ui.input, { flex: 1, letterSpacing: 2, fontWeight: '700' }]}
          value={guess}
          onChangeText={setGuess}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder={`${state.length} harf`}
          maxLength={30}
        />
        <Pressable onPress={() => setGuess('')} hitSlop={8}>
          <Text style={{ color: colors.muted, fontWeight: '700' }}>Sil</Text>
        </Pressable>
      </View>
      <Button
        label="Tahmin et"
        loading={busy}
        disabled={!guess.trim() || disabled}
        onPress={() => void onMove({ guess }).then(() => setGuess(''))}
      />
    </>
  );
}

/** Bilgi yarışması: her soruda bir seçenek */
function QuizBoard({ state, busy, disabled, onMove }: BoardProps) {
  const questions = state.questions ?? [];
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  return (
    <>
      {questions.map((q, qi) => (
        <View key={qi} style={{ gap: 6 }}>
          <Text style={{ fontWeight: '700' }}>
            {qi + 1}. {q.text}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {q.options?.map((o, oi) => {
              const active = answers[qi] === oi;
              return (
                <Pressable
                  key={oi}
                  onPress={() => setAnswers((a) => a.map((v, i) => (i === qi ? oi : v)))}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: active ? colors.brand : colors.border,
                    backgroundColor: active ? colors.brandSoft : colors.card,
                  }}
                >
                  <Text style={{ color: active ? colors.brand : colors.text, fontWeight: '600' }}>{o}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      <Button
        label="Cevapları gönder"
        loading={busy}
        disabled={disabled || answers.some((a) => a === null)}
        onPress={() => void onMove({ answers: answers as number[] })}
      />
    </>
  );
}

/** Hızlı hesap: sayı cevaplar */
function MathBoard({ state, busy, disabled, onMove }: BoardProps) {
  const questions = state.questions ?? [];
  const [answers, setAnswers] = useState<string[]>(() => questions.map(() => ''));
  const parsed = answers.map((a) => Number.parseInt(a.trim(), 10));
  return (
    <>
      {questions.map((q, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ fontWeight: '800', fontSize: 18, minWidth: 110, fontVariant: ['tabular-nums'] }}>
            {q.text} =
          </Text>
          <TextInput
            style={[ui.input, { flex: 1 }]}
            value={answers[i]}
            onChangeText={(t) => setAnswers((a) => a.map((v, j) => (j === i ? t.replace(/[^0-9-]/g, '') : v)))}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="?"
          />
        </View>
      ))}
      <Button
        label="Gönder"
        loading={busy}
        disabled={disabled || parsed.some((n) => Number.isNaN(n))}
        onPress={() => void onMove({ answers: parsed })}
      />
    </>
  );
}

/** Sayı avı: tahmin et, yukarı/aşağı ipucu */
function NumberBoard({ state, busy, disabled, onMove }: BoardProps) {
  const [value, setValue] = useState('');
  const n = Number.parseInt(value, 10);
  return (
    <>
      {state.guesses?.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {state.guesses.map((g, i) => (
            <Text
              key={i}
              style={{
                backgroundColor: colors.brandSoft,
                color: colors.brand,
                fontWeight: '700',
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 4,
                overflow: 'hidden',
              }}
            >
              {g.value} {g.result === 'UP' ? '⬆️' : g.result === 'DOWN' ? '⬇️' : '✅'}
            </Text>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          style={[ui.input, { flex: 1 }]}
          value={value}
          onChangeText={(t) => setValue(t.replace(/\D/g, ''))}
          keyboardType="number-pad"
          maxLength={3}
          placeholder={`1-${NUMBER_MAX}`}
        />
      </View>
      <Button
        label="Tahmin et"
        loading={busy}
        disabled={disabled || !(n >= 1 && n <= NUMBER_MAX)}
        onPress={() => void onMove({ number: n }).then(() => setValue(''))}
      />
    </>
  );
}

/** Hafıza kartları: kartı aç, ikinciyi seç; eşleşirse açık kalır */
function MemoryBoard({ state, busy, disabled, onMove }: BoardProps) {
  // Son hamlede açılan iki kart kısa süre görünür
  const [peek, setPeek] = useState<{ indexes: number[]; faces: string[] } | null>(null);
  const cards = state.cards ?? [];

  async function pick(i: number) {
    if (busy || disabled || cards[i] || peek) return;
    const s = await onMove({ flip: [i] });
    const flip = s?.lastFlip;
    if (s && flip && flip.indexes.includes(i) && !flip.match) {
      setPeek({ indexes: flip.indexes, faces: flip.faces });
      setTimeout(() => setPeek(null), 900);
    }
  }

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
      {cards.map((face, i) => {
        const peekIdx = peek?.indexes.indexOf(i) ?? -1;
        const shown = face ?? (peekIdx >= 0 ? peek!.faces[peekIdx] : null);
        return (
          <Pressable
            key={i}
            onPress={() => void pick(i)}
            style={{
              width: 62,
              height: 70,
              borderRadius: 10,
              borderWidth: 2,
              borderColor: shown ? (peekIdx >= 0 ? colors.danger : colors.success) : colors.brand,
              backgroundColor: shown ? colors.card : colors.brand,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {shown ? (
              <Text style={{ fontSize: 30 }}>{shown}</Text>
            ) : (
              <Text style={{ color: '#fff', fontWeight: '900' }}>ÜFF</Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
