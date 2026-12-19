import { useState } from 'react';
import { View } from 'react-native';
import { Text, TextInput } from '../Text';
import { KVKK_VERSION, PASSWORD_MIN_LENGTH, normalizeReferralCode, normalizeTrPhone } from '@uff/shared';
import { api } from '../api';
import { Button, LinkButton } from '../components';
import { useSession } from '../session';
import { colors, ui } from '../theme';
import { CheckRow, KvkkModal } from './Kvkk';

/**
 * Giriş / kayıt formu. Sipariş vermeden önce ve "Hesabım" sekmesinde
 * kullanılır. Telefon numarası şimdilik SMS ile doğrulanmıyor.
 */
export function AuthForm({ intro, onDone }: { intro?: string; onDone?: () => void }) {
  const session = useSession();
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kvkk, setKvkk] = useState(false);
  const [showKvkk, setShowKvkk] = useState(false);

  async function submit() {
    setError(null);
    const p = normalizeTrPhone(phone);
    if (!p) return setError('Cep telefonu 05XX XXX XX XX biçiminde olmalı');
    if (mode === 'signup' && name.trim().length < 2) return setError('Adınızı yazın');
    if (mode === 'signup' && !isEmail(email))
      return setError('Geçerli bir e-posta adresi yazın (ör. adiniz@gmail.com)');
    if (mode === 'signup' && password.length < PASSWORD_MIN_LENGTH)
      return setError(`Şifre en az ${PASSWORD_MIN_LENGTH} karakter olmalı`);
    if (!password) return setError('Şifre gerekli');
    if (mode === 'signup' && !kvkk)
      return setError('Hesap oluşturmak için KVKK Aydınlatma Metni’ni onaylamalısın');

    setBusy(true);
    try {
      const res =
        mode === 'login'
          ? await api.login({ phone: p, password })
          : await api.signup({
              name: name.trim(),
              phone: p,
              email: email.trim().toLowerCase(),
              password,
              acceptKvkk: true,
              kvkkVersion: KVKK_VERSION,
              ...(normalizeReferralCode(referralCode) ? { referralCode: normalizeReferralCode(referralCode) } : {}),
            });
      await session.signIn(res);
      onDone?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (mode === 'forgot')
    return (
      <ForgotPassword
        initialPhone={phone}
        onCancel={() => setMode('login')}
        onDone={async (p, newPassword) => {
          await session.signIn(await api.login({ phone: p, password: newPassword }));
          onDone?.();
        }}
      />
    );

  return (
    <View style={{ gap: 10 }}>
      <Text style={ui.title}>{mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'}</Text>
      {intro ? <Text style={ui.muted}>{intro}</Text> : null}
      {mode === 'signup' ? (
        <TextInput
          style={ui.input}
          placeholder="Ad soyad"
          value={name}
          onChangeText={setName}
          autoComplete="name"
        />
      ) : null}
      <TextInput
        style={ui.input}
        placeholder="Cep telefonu (05XX XXX XX XX)"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
      />
      {mode === 'signup' ? (
        <TextInput
          style={ui.input}
          placeholder="E-posta (ör. adiniz@gmail.com)"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
        />
      ) : null}
      <TextInput
        style={ui.input}
        placeholder={mode === 'signup' ? `Şifre (en az ${PASSWORD_MIN_LENGTH} karakter)` : 'Şifre'}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
        onSubmitEditing={() => void submit()}
      />
      {mode === 'signup' ? (
        <TextInput
          style={ui.input}
          placeholder="Davet kodu (varsa)"
          value={referralCode}
          onChangeText={(t) => setReferralCode(t.toLocaleUpperCase('en-US').slice(0, 10))}
          autoCapitalize="characters"
          autoCorrect={false}
        />
      ) : null}
      {mode === 'signup' ? (
        <CheckRow checked={kvkk} onToggle={() => setKvkk((v) => !v)}>
          <Text>
            <Text
              style={{ color: colors.brand, fontWeight: '700' }}
              onPress={() => setShowKvkk(true)}
              suppressHighlighting
            >
              KVKK Aydınlatma Metni
            </Text>
            {"'ni okudum, kişisel verilerimin bu metinde açıklandığı şekilde işlenmesini onaylıyorum."}
          </Text>
        </CheckRow>
      ) : null}
      <KvkkModal visible={showKvkk} onClose={() => setShowKvkk(false)} />
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <Button
        label={mode === 'login' ? 'Giriş yap' : 'Kayıt ol'}
        onPress={() => void submit()}
        loading={busy}
      />
      {mode === 'login' ? (
        <LinkButton
          label="Şifremi unuttum"
          onPress={() => {
            setError(null);
            setMode('forgot');
          }}
        />
      ) : null}
      <LinkButton
        label={mode === 'login' ? 'Hesabın yok mu? Kayıt ol' : 'Zaten hesabın var mı? Giriş yap'}
        onPress={() => {
          setError(null);
          setMode(mode === 'login' ? 'signup' : 'login');
        }}
      />
      {mode === 'signup' ? (
        <Text style={[ui.muted, { fontSize: 13, color: colors.muted }]}>
          Daha önce bu numarayla sipariş verdiysen eski siparişlerin de hesabında görünür.
        </Text>
      ) : null}
    </View>
  );
}

/** Basit e-posta kontrolü (sunucu ayrıca doğrular) */
export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

/** Şifremi unuttum: telefona (ya da ÜFF ekibinden) gelen 6 haneli kodla yeni şifre */
function ForgotPassword({
  initialPhone,
  onCancel,
  onDone,
}: {
  initialPhone: string;
  onCancel: () => void;
  onDone: (phone: string, newPassword: string) => Promise<void>;
}) {
  const [phone, setPhone] = useState(initialPhone);
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [info, setInfo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function request() {
    setError(null);
    const p = normalizeTrPhone(phone);
    if (!p) return setError('Cep telefonu 05XX XXX XX XX biçiminde olmalı');
    setBusy(true);
    try {
      const res = await api.forgotPassword({ login: p, account: 'customer' });
      setInfo(`${res.message} Kod ${res.expiresInMinutes} dakika geçerli.`);
      setStep('code');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    setError(null);
    const p = normalizeTrPhone(phone)!;
    if (!/^\d{6}$/.test(code.trim())) return setError('6 haneli kodu yaz');
    if (password.length < PASSWORD_MIN_LENGTH) return setError(`Yeni şifre en az ${PASSWORD_MIN_LENGTH} karakter olmalı`);
    setBusy(true);
    try {
      await api.resetPassword({ login: p, account: 'customer', code: code.trim(), newPassword: password });
      await onDone(p, password);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 10 }}>
      <Text style={ui.title}>Şifremi unuttum</Text>
      {step === 'phone' ? (
        <>
          <Text style={ui.muted}>Hesabına kayıtlı cep telefonunu yaz, sana 6 haneli bir kod gönderelim.</Text>
          <TextInput
            style={ui.input}
            placeholder="Cep telefonu (05XX XXX XX XX)"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
          />
          {error ? <Text style={ui.error}>{error}</Text> : null}
          <Button label="Kod gönder" loading={busy} onPress={() => void request()} />
        </>
      ) : (
        <>
          {info ? <Text style={[ui.card, { backgroundColor: colors.brandSoft }]}>{info}</Text> : null}
          <TextInput
            style={[ui.input, { letterSpacing: 6, fontWeight: '700', textAlign: 'center' }]}
            placeholder="6 haneli kod"
            value={code}
            onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
          />
          <TextInput
            style={ui.input}
            placeholder={`Yeni şifre (en az ${PASSWORD_MIN_LENGTH} karakter)`}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
          />
          {error ? <Text style={ui.error}>{error}</Text> : null}
          <Button label="Şifremi değiştir ve giriş yap" loading={busy} onPress={() => void reset()} />
          <LinkButton label="Kodu tekrar iste" onPress={() => setStep('phone')} />
        </>
      )}
      <LinkButton label="Girişe dön" onPress={onCancel} />
    </View>
  );
}
