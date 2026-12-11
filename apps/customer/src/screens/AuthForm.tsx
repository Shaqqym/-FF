import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { KVKK_VERSION, PASSWORD_MIN_LENGTH, normalizeTrPhone } from '@uff/shared';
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
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kvkk, setKvkk] = useState(false);
  const [showKvkk, setShowKvkk] = useState(false);

  async function submit() {
    setError(null);
    const p = normalizeTrPhone(phone);
    if (!p) return setError('Cep telefonu 05XX XXX XX XX biçiminde olmalı');
    if (mode === 'signup' && name.trim().length < 2) return setError('Adınızı yazın');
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
              password,
              acceptKvkk: true,
              kvkkVersion: KVKK_VERSION,
            });
      await session.signIn(res);
      onDone?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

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
