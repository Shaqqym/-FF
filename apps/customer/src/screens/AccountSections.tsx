import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, View } from 'react-native';
import {
  DEFAULT_CUSTOMER_PREFERENCES,
  LOGIN_LOCK_MINUTES,
  LOGIN_MAX_FAILURES,
  PASSWORD_MIN_LENGTH,
  normalizeTrPhone,
  type CustomerPreferences,
  type LoginAttemptDto,
  type SavedCardDto,
  type SavedCardsResponse,
} from '@uff/shared';
import Constants from 'expo-constants';
import { api } from '../api';
import {
  Button,
  Header,
  IconBadge,
  LinkButton,
  MenuGroup,
  MenuRow,
  Notice,
  SecondaryButton,
  SectionLabel,
  Toggle,
} from '../components';
import { usePrefs } from '../prefs';
import { registerForPush, unregisterPush } from '../push';
import { useSession } from '../session';
import { Text, TextInput } from '../Text';
import { colors, shadow, ui } from '../theme';
import { AddressBook } from './Addresses';
import { isEmail } from './AuthForm';
import { ReferralSection } from './Referral';

export type AccountSection =
  | 'profile'
  | 'addresses'
  | 'cards'
  | 'email'
  | 'phone'
  | 'preferences'
  | 'security'
  | 'settings'
  | 'referral';

const TITLES: Record<AccountSection, string> = {
  profile: 'Kullanıcı bilgileri',
  addresses: 'Adreslerim',
  cards: 'Kayıtlı kartlarım',
  email: 'E-posta değişikliği',
  phone: 'Telefon değişikliği',
  preferences: 'Duyuru tercihleri',
  security: 'Güvenlik',
  settings: 'Ayarlar',
  referral: 'Arkadaşını davet et',
};

export function AccountSectionScreen({ section, onBack }: { section: AccountSection; onBack: () => void }) {
  const { customer } = useSession();
  let body: ReactNode;
  if (section === 'settings') body = <SettingsSection />;
  else if (!customer)
    body = <Text style={ui.muted}>Bu bölüm için giriş yapmalısın. Hesabım sekmesinden giriş yapabilirsin.</Text>;
  else
    body =
      section === 'profile' ? (
        <ProfileSection />
      ) : section === 'addresses' ? (
        <AddressBook />
      ) : section === 'cards' ? (
        <CardsSection />
      ) : section === 'email' ? (
        <EmailSection onDone={onBack} />
      ) : section === 'phone' ? (
        <PhoneSection onDone={onBack} />
      ) : section === 'preferences' ? (
        <PreferencesSection />
      ) : section === 'referral' ? (
        <ReferralSection />
      ) : (
        <SecuritySection />
      );
  return (
    <View style={ui.screen}>
      <Header title={TITLES[section]} onBack={onBack} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
    </View>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={[ui.muted, { fontSize: 13, fontWeight: '600' }]}>{label}</Text>
      {children}
    </View>
  );
}

function ReadOnly({ value }: { value: string }) {
  return (
    <Text
      style={[
        ui.input,
        { backgroundColor: colors.bg, color: colors.muted, paddingVertical: 13, overflow: 'hidden' },
      ]}
    >
      {value}
    </Text>
  );
}

// ---- Kullanıcı bilgileri ----

function ProfileSection() {
  const { customer, setCustomer } = useSession();
  const [name, setName] = useState(customer?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  if (!customer) return null;

  async function save() {
    setMessage(null);
    if (name.trim().length < 2) return setMessage({ text: 'Adını ve soyadını yaz', ok: false });
    setSaving(true);
    try {
      setCustomer(await api.updateMe(name.trim()));
      setMessage({ text: 'Bilgilerin kaydedildi', ok: true });
    } catch (e) {
      setMessage({ text: (e as Error).message, ok: false });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
    <View style={[ui.card, shadow(1), { gap: 14 }]}>
      <Field label="Ad soyad">
        <TextInput style={ui.input} value={name} onChangeText={setName} autoComplete="name" />
      </Field>
      <Field label="Cep telefonu">
        <ReadOnly value={customer.phone} />
      </Field>
      <Field label="E-posta">
        <ReadOnly value={customer.email ?? 'Eklenmemiş (E-posta değişikliği bölümünden ekleyebilirsin)'} />
      </Field>
      {customer.createdAt ? (
        <Text style={[ui.muted, { fontSize: 13 }]}>
          ÜFF üyesi: {new Date(customer.createdAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}
        </Text>
      ) : null}
      <Text style={[ui.muted, { fontSize: 13 }]}>
        Telefon numaranı ve e-postanı Hesabım menüsündeki Telefon değişikliği ve E-posta değişikliği bölümlerinden
        değiştirebilirsin.
      </Text>
      {message ? <Notice text={message.text} tone={message.ok ? 'success' : 'danger'} /> : null}
      <Button
        label="Kaydet"
        onPress={() => void save()}
        loading={saving}
        disabled={name.trim() === (customer.name ?? '')}
      />
    </View>

    <DeleteAccount />
    </>
  );
}

// ---- Kayıtlı kartlar ----

const BRAND_LABEL: Record<string, string> = {
  VISA: 'VISA',
  MASTER_CARD: 'Mastercard',
  TROY: 'TROY',
  AMERICAN_EXPRESS: 'Amex',
};
const BRAND_BG: Record<string, string> = {
  VISA: '#1a1f71',
  MASTER_CARD: '#252525',
  TROY: '#00797b',
  AMERICAN_EXPRESS: '#2e77bc',
};

function CardsSection() {
  const [data, setData] = useState<SavedCardsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  const load = () =>
    api
      .savedCards()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);

  async function remove(card: SavedCardDto) {
    setBusy(card.token);
    try {
      setData(await api.deleteCard(card.token));
      setConfirm(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <View style={[ui.card, { flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: colors.successSoft, borderColor: colors.successSoft }]}>
        <Text style={{ fontSize: 24 }}>🔒</Text>
        <Text style={{ flex: 1, color: colors.text, fontSize: 13 }}>
          Kart numaran ÜFF sunucularına hiç gelmez. Kartlar, BDDK lisanslı ödeme kuruluşu iyzico'da şifreli
          saklanır; burada yalnızca son 4 hanesini görürsün.
        </Text>
      </View>
      {error ? <Notice text={error} tone="danger" /> : null}
      {!data && !error ? <ActivityIndicator color={colors.brand} style={{ marginTop: 24 }} /> : null}
      {data?.cards.map((c) => {
        const assoc = c.association ?? '';
        return (
          <View key={c.token} style={{ gap: 8 }}>
            <View
              style={[
                {
                  borderRadius: 18,
                  padding: 18,
                  gap: 18,
                  backgroundColor: BRAND_BG[assoc] ?? colors.brand,
                },
                shadow(2),
              ]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>{c.bankName ?? c.alias ?? 'Kart'}</Text>
                <Text style={{ color: '#fff', fontWeight: '900', fontStyle: 'italic' }}>{BRAND_LABEL[assoc] ?? assoc}</Text>
              </View>
              <Text style={{ color: '#fff', fontSize: 20, letterSpacing: 3, fontWeight: '700' }}>
                •••• •••• •••• {c.lastFour}
              </Text>
              <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12 }}>
                {[c.alias, c.type === 'DEBIT_CARD' ? 'Banka kartı' : c.type === 'CREDIT_CARD' ? 'Kredi kartı' : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            {confirm === c.token ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <SecondaryButton label="Vazgeç" onPress={() => setConfirm(null)} />
                </View>
                <View style={{ flex: 1 }}>
                  <SecondaryButton label="Evet, sil" danger loading={busy === c.token} onPress={() => void remove(c)} />
                </View>
              </View>
            ) : (
              <Pressable onPress={() => setConfirm(c.token)} hitSlop={8} style={{ alignSelf: 'flex-end' }}>
                <Text style={{ color: colors.danger, fontWeight: '700' }}>Kartı sil</Text>
              </Pressable>
            )}
          </View>
        );
      })}
      {data && !data.cards.length ? (
        <View style={[ui.card, { alignItems: 'center', gap: 8, paddingVertical: 28 }]}>
          <IconBadge icon="💳" size={56} />
          <Text style={[ui.h2, { textAlign: 'center' }]}>Kayıtlı kartın yok</Text>
          <Text style={[ui.muted, { textAlign: 'center' }]}>
            {data.available
              ? 'Online ödemede iyzico sayfasında "Kartımı kaydet"i işaretlersen kartın burada görünür ve sonraki siparişlerde tek dokunuşla ödersin.'
              : 'Online kartla ödeme açıldığında, ödeme sayfasında kartını kaydedebileceksin.'}
          </Text>
        </View>
      ) : null}
    </>
  );
}

// ---- E-posta değişikliği ----

function EmailSection({ onDone }: { onDone: () => void }) {
  const { customer, setCustomer } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function save() {
    setError(null);
    if (!isEmail(email)) return setError('Geçerli bir e-posta adresi yaz (ör. adiniz@gmail.com)');
    if (email.trim().toLowerCase() === customer?.email) return setError('Bu zaten kayıtlı e-postan');
    if (!password) return setError('Güvenliğin için şifreni yaz');
    setBusy(true);
    try {
      setCustomer(await api.changeEmail({ email: email.trim().toLowerCase(), password }));
      setDone(true);
      setPassword('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <View style={[ui.card, shadow(1), { alignItems: 'center', gap: 10, paddingVertical: 24 }]}>
        <IconBadge icon="✅" tone="success" size={56} />
        <Text style={ui.h2}>E-posta adresin güncellendi</Text>
        <Text style={ui.muted}>{customer?.email}</Text>
        <Button label="Tamam" onPress={onDone} />
      </View>
    );

  return (
    <View style={[ui.card, shadow(1), { gap: 14 }]}>
      <Field label="Şu anki e-posta">
        <ReadOnly value={customer?.email ?? 'Eklenmemiş'} />
      </Field>
      <Field label={customer?.email ? 'Yeni e-posta' : 'E-posta'}>
        <TextInput
          style={ui.input}
          value={email}
          onChangeText={setEmail}
          placeholder="adiniz@gmail.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
        />
      </Field>
      <Field label="Şifren (güvenlik için)">
        <TextInput
          style={ui.input}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          onSubmitEditing={() => void save()}
        />
      </Field>
      {error ? <Notice text={error} tone="danger" /> : null}
      <Button label="E-postayı kaydet" onPress={() => void save()} loading={busy} />
    </View>
  );
}

// ---- Telefon değişikliği ----

function PhoneSection({ onDone }: { onDone: () => void }) {
  const { customer, setCustomer } = useSession();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'form' | 'code' | 'done'>('form');
  const [pending, setPending] = useState<{ phone: string; info: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setError(null);
    const p = normalizeTrPhone(phone);
    if (!p) return setError('Cep telefonu 05XX XXX XX XX biçiminde olmalı');
    if (p === customer?.phone) return setError('Bu zaten kayıtlı numaran');
    if (!password) return setError('Güvenliğin için şifreni yaz');
    setBusy(true);
    try {
      const res = await api.changePhone({ phone: p, password });
      setPassword('');
      if (res.status === 'CHANGED' && res.customer) {
        setCustomer(res.customer);
        setStep('done');
      } else {
        setPending({ phone: res.phone, info: `${res.message} Kod ${res.expiresInMinutes ?? 15} dakika geçerli.` });
        setCode('');
        setStep('code');
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setError(null);
    if (!pending) return;
    if (!/^\d{6}$/.test(code)) return setError('6 haneli kodu yaz');
    setBusy(true);
    try {
      const res = await api.verifyPhone({ phone: pending.phone, code });
      if (res.customer) setCustomer(res.customer);
      setStep('done');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (step === 'done')
    return (
      <View style={[ui.card, shadow(1), { alignItems: 'center', gap: 10, paddingVertical: 24 }]}>
        <IconBadge icon="✅" tone="success" size={56} />
        <Text style={ui.h2}>Telefon numaran güncellendi</Text>
        <Text style={ui.muted}>{customer?.phone}</Text>
        <Text style={[ui.muted, { textAlign: 'center' }]}>
          Bundan sonra bu numara ve şifrenle giriş yapacaksın. Restoran ve kurye seni bu numaradan arar.
        </Text>
        <Button label="Tamam" onPress={onDone} />
      </View>
    );

  if (step === 'code' && pending)
    return (
      <View style={[ui.card, shadow(1), { gap: 14 }]}>
        <Notice text={pending.info} tone="success" />
        <Field label="Doğrulama kodu">
          <TextInput
            style={[ui.input, { letterSpacing: 6, fontWeight: '700', textAlign: 'center' }]}
            placeholder="6 haneli kod"
            value={code}
            onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            onSubmitEditing={() => void verify()}
          />
        </Field>
        {error ? <Notice text={error} tone="danger" /> : null}
        <Button label="Numarayı doğrula" onPress={() => void verify()} loading={busy} />
        <LinkButton
          label="Kod gelmedi / numarayı düzelt"
          onPress={() => {
            setError(null);
            setStep('form');
          }}
        />
      </View>
    );

  return (
    <View style={[ui.card, shadow(1), { gap: 14 }]}>
      <Field label="Şu anki numara">
        <ReadOnly value={customer?.phone ?? ''} />
      </Field>
      <Field label="Yeni cep telefonu">
        <TextInput
          style={ui.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="05XX XXX XX XX"
          keyboardType="phone-pad"
          autoComplete="tel"
        />
      </Field>
      <Field label="Şifren (güvenlik için)">
        <TextInput
          style={ui.input}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          onSubmitEditing={() => void start()}
        />
      </Field>
      <Text style={[ui.muted, { fontSize: 13 }]}>
        Telefon numaran giriş bilgindir. Değiştirince bu numara ve şifrenle giriş yaparsın; teslim edilmemiş
        siparişlerinde de yeni numaran görünür.
      </Text>
      {error ? <Notice text={error} tone="danger" /> : null}
      <Button label="Numarayı değiştir" onPress={() => void start()} loading={busy} />
    </View>
  );
}

// ---- Duyuru tercihleri ----

function PreferencesSection() {
  const { customer, setCustomer } = useSession();
  const [prefs, setPrefs] = useState<CustomerPreferences>(customer?.preferences ?? DEFAULT_CUSTOMER_PREFERENCES);
  const [error, setError] = useState<string | null>(null);

  async function set(key: keyof CustomerPreferences, value: boolean) {
    const before = prefs;
    setPrefs({ ...prefs, [key]: value });
    setError(null);
    try {
      setCustomer(await api.updatePreferences({ [key]: value }));
    } catch (e) {
      setPrefs(before);
      setError((e as Error).message);
    }
  }

  const row = (key: keyof CustomerPreferences, icon: string, title: string, subtitle: string, last = false) => (
    <MenuRow icon={icon} title={title} subtitle={subtitle} right={<Toggle value={prefs[key]} onChange={(v) => void set(key, v)} />} last={last} />
  );

  return (
    <>
      <Text style={ui.muted}>
        Kampanya, sürpriz paket ve yenilik duyurularını hangi kanallardan almak istediğini seç. Sipariş durumu
        bildirimleri (yola çıktı, teslim edildi) bu tercihlerden etkilenmez.
      </Text>
      <MenuGroup>
        {row('campaignPush', '🔔', 'Uygulama bildirimi', 'Sürpriz paket açılınca ve kampanyalarda')}
        {row('campaignEmail', '✉️', 'E-posta', customer?.email ? customer.email : 'Önce e-posta adresini ekle')}
        {row('campaignSms', '💬', 'SMS', customer?.phone ?? '', true)}
      </MenuGroup>
      {error ? <Notice text={error} tone="danger" /> : null}
      <Text style={[ui.muted, { fontSize: 12 }]}>
        İzinlerini istediğin zaman buradan geri alabilirsin (6563 sayılı Kanun ve Ticari İletişim Yönetmeliği).
      </Text>
    </>
  );
}

// ---- Güvenlik ----

function SecuritySection() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [history, setHistory] = useState<LoginAttemptDto[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'ok' | 'fail'>('all');

  useEffect(() => {
    api
      .loginHistory()
      .then(setHistory)
      .catch((e: Error) => setHistoryError(e.message));
  }, []);

  async function change() {
    setMessage(null);
    if (!current) return setMessage({ text: 'Mevcut şifreni yaz', ok: false });
    if (next.length < PASSWORD_MIN_LENGTH)
      return setMessage({ text: `Yeni şifre en az ${PASSWORD_MIN_LENGTH} karakter olmalı`, ok: false });
    if (next !== repeat) return setMessage({ text: 'Yeni şifreler birbirini tutmuyor', ok: false });
    setBusy(true);
    try {
      await api.changePassword({ currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setRepeat('');
      setMessage({ text: 'Şifren değişti. Diğer cihazlardaki oturumların kapatıldı.', ok: true });
    } catch (e) {
      setMessage({ text: (e as Error).message, ok: false });
    } finally {
      setBusy(false);
    }
  }

  const failed = history?.filter((h) => !h.success).length ?? 0;
  const shown = (history ?? []).filter((h) => (filter === 'all' ? true : filter === 'ok' ? h.success : !h.success));

  return (
    <>
      <SectionLabel>Şifre değişikliği</SectionLabel>
      <View style={[ui.card, shadow(1), { gap: 12 }]}>
        <Field label="Mevcut şifre">
          <TextInput style={ui.input} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
        </Field>
        <Field label={`Yeni şifre (en az ${PASSWORD_MIN_LENGTH} karakter)`}>
          <TextInput style={ui.input} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" />
        </Field>
        <Field label="Yeni şifre (tekrar)">
          <TextInput
            style={ui.input}
            value={repeat}
            onChangeText={setRepeat}
            secureTextEntry
            autoComplete="new-password"
            onSubmitEditing={() => void change()}
          />
        </Field>
        <PasswordStrength value={next} />
        {message ? <Notice text={message.text} tone={message.ok ? 'success' : 'danger'} /> : null}
        <Button label="Şifremi değiştir" onPress={() => void change()} loading={busy} />
      </View>

      <SectionLabel>Giriş geçmişi</SectionLabel>
      <View style={[ui.card, { flexDirection: 'row', gap: 10, alignItems: 'center' }]}>
        <Text style={{ fontSize: 22 }}>{failed ? '⚠️' : '✅'}</Text>
        <Text style={{ flex: 1, fontSize: 13 }}>
          {failed
            ? `Son girişlerde ${failed} başarısız deneme var. Sen değilsen şifreni hemen değiştir.`
            : 'Son girişlerinde başarısız deneme yok.'}{' '}
          <Text style={ui.muted}>
            {LOGIN_MAX_FAILURES} hatalı denemeden sonra giriş {LOGIN_LOCK_MINUTES} dakika kilitlenir.
          </Text>
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(
          [
            ['all', 'Tümü'],
            ['ok', 'Başarılı'],
            ['fail', 'Başarısız'],
          ] as const
        ).map(([k, label]) => (
          <Pressable
            key={k}
            onPress={() => setFilter(k)}
            style={{
              flex: 1,
              paddingVertical: 9,
              borderRadius: 12,
              alignItems: 'center',
              backgroundColor: filter === k ? colors.brand : colors.card,
              borderWidth: 1,
              borderColor: filter === k ? colors.brand : colors.border,
            }}
          >
            <Text style={{ fontWeight: '700', color: filter === k ? colors.onBrand : colors.text }}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {historyError ? <Notice text={historyError} tone="danger" /> : null}
      {!history && !historyError ? <ActivityIndicator color={colors.brand} /> : null}
      {history ? (
        <MenuGroup>
          {shown.length ? (
            shown.map((h, i) => (
              <MenuRow
                key={h.id}
                icon={h.success ? '✅' : '⛔'}
                danger={!h.success}
                title={h.success ? 'Başarılı giriş' : `Başarısız giriş${h.reason ? ` · ${h.reason}` : ''}`}
                subtitle={[
                  new Date(h.createdAt).toLocaleString('tr-TR', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                  h.device,
                  h.ip ? `IP ${h.ip}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                last={i === shown.length - 1}
              />
            ))
          ) : (
            <Text style={[ui.muted, { padding: 16 }]}>Bu filtrede kayıt yok.</Text>
          )}
        </MenuGroup>
      ) : null}
      <Text style={[ui.muted, { fontSize: 12 }]}>Son 30 giriş denemesi gösterilir.</Text>
    </>
  );
}

/** Hesabımı sil: şifre + ikinci onayla, kalıcı (App Store / Google Play şartı) */
function DeleteAccount() {
  const { signOut } = useSession();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setError(null);
    if (!password) return setError('Silmek için şifreni yaz');
    if (!confirm) return setConfirm(true);
    setBusy(true);
    try {
      await api.deleteAccount(password);
      await unregisterPush().catch(() => undefined);
      await signOut();
    } catch (e) {
      setError((e as Error).message);
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SectionLabel>Hesabı sil</SectionLabel>
      <View style={[ui.card, shadow(1), { gap: 10 }]}>
        {!open ? (
          <>
            <Text style={ui.muted}>Hesabını ve kişisel bilgilerini kalıcı olarak silebilirsin.</Text>
            <SecondaryButton label="Hesabımı sil" danger onPress={() => setOpen(true)} />
          </>
        ) : (
          <>
            <Text style={{ fontWeight: '700' }}>Hesabını silersen:</Text>
            <Text style={{ fontSize: 13, lineHeight: 20 }}>
              {'• Adın, telefonun, e-postan, kayıtlı adreslerin ve kartların silinir.\n' +
                '• ÜFF Cüzdan’daki ÜFFpara ve puanların silinir, geri alınamaz.\n' +
                '• Geçmiş siparişlerin, mali mevzuat gereği kişisel bilgilerin çıkarılarak saklanır.\n' +
                '• Aynı telefon ya da e-postayla daha sonra yeni hesap açabilirsin, ama o hesap kampanyalardan ve ücretsiz teslimattan yararlanamaz.\n' +
                '• Devam eden bir siparişin varsa önce tamamlanmasını beklemelisin.'}
            </Text>
            <Field label="Şifren">
              <TextInput
                style={ui.input}
                value={password}
                onChangeText={(v) => {
                  setPassword(v);
                  setConfirm(false);
                }}
                secureTextEntry
                autoComplete="current-password"
              />
            </Field>
            {error ? <Notice text={error} tone="danger" /> : null}
            {confirm ? (
              <Notice text="Emin misin? Bu işlem geri alınamaz. Onaylamak için tekrar dokun." tone="danger" />
            ) : null}
            <SecondaryButton
              label={confirm ? 'Evet, hesabımı kalıcı olarak sil' : 'Hesabımı kalıcı olarak sil'}
              danger
              loading={busy}
              onPress={() => void remove()}
            />
            <SecondaryButton
              label="Vazgeç"
              onPress={() => {
                setOpen(false);
                setPassword('');
                setConfirm(false);
                setError(null);
              }}
            />
          </>
        )}
      </View>
    </>
  );
}

function PasswordStrength({ value }: { value: string }) {
  if (!value) return null;
  const score =
    Number(value.length >= PASSWORD_MIN_LENGTH) +
    Number(value.length >= 12) +
    Number(/[A-ZÇĞİÖŞÜ]/.test(value) && /[a-zçğıöşü]/.test(value)) +
    Number(/\d/.test(value)) +
    Number(/[^A-Za-z0-9çğıöşüÇĞİÖŞÜ]/.test(value));
  const level = score <= 2 ? 0 : score <= 3 ? 1 : 2;
  const label = ['Zayıf', 'Orta', 'Güçlü'][level]!;
  const color = [colors.danger, colors.warning, colors.success][level]!;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i <= level ? color : colors.border }} />
        ))}
      </View>
      <Text style={{ fontSize: 12, color, fontWeight: '700' }}>Şifre gücü: {label}</Text>
    </View>
  );
}

// ---- Ayarlar ----

function SettingsSection() {
  const prefs = usePrefs();
  const { customer } = useSession();
  const [busy, setBusy] = useState(false);

  async function setNotifications(on: boolean) {
    prefs.update({ notifications: on });
    if (Platform.OS === 'web' || !customer) return;
    setBusy(true);
    try {
      await (on ? registerForPush() : unregisterPush());
    } finally {
      setBusy(false);
    }
  }

  const themeOption = (value: 'light' | 'dark' | 'system', icon: string, label: string) => {
    const active = prefs.theme === value;
    return (
      <Pressable
        key={value}
        onPress={() => prefs.update({ theme: value })}
        accessibilityRole="radio"
        accessibilityState={{ selected: active }}
        style={{
          flex: 1,
          alignItems: 'center',
          gap: 6,
          paddingVertical: 14,
          borderRadius: 16,
          borderWidth: 2,
          borderColor: active ? colors.brand : colors.border,
          backgroundColor: active ? colors.brandSoft : colors.card,
        }}
      >
        <Text style={{ fontSize: 26 }}>{icon}</Text>
        <Text style={{ fontWeight: '700', color: active ? colors.brand : colors.text }}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <>
      <SectionLabel>Görünüm</SectionLabel>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {themeOption('light', '☀️', 'Açık')}
        {themeOption('dark', '🌙', 'Koyu')}
        {themeOption('system', '📱', 'Telefona göre')}
      </View>

      <SectionLabel>Bildirimler</SectionLabel>
      <MenuGroup>
        <MenuRow
          icon="🔔"
          title="Bildirimler"
          subtitle={
            prefs.notifications
              ? 'Açık: sipariş durumu, sürpriz paketler ve destek yanıtları'
              : 'Kapalı: bu telefona bildirim gönderilmez'
          }
          right={busy ? <ActivityIndicator color={colors.brand} /> : <Toggle value={prefs.notifications} onChange={(v) => void setNotifications(v)} />}
          last
        />
      </MenuGroup>
      {!customer ? (
        <Text style={[ui.muted, { fontSize: 13 }]}>Bildirim almak için giriş yapmalısın.</Text>
      ) : null}
      {customer ? (
        <Text style={[ui.muted, { fontSize: 13 }]}>
          Hangi kampanya duyurularını alacağını Hesabım › Duyuru tercihleri'nden seçebilirsin.
        </Text>
      ) : null}

      <SectionLabel>Uygulama</SectionLabel>
      <MenuGroup>
        <MenuRow icon="ℹ️" title="ÜFF" subtitle={`Sürüm ${Constants.expoConfig?.version ?? '1.0.0'} · Isparta`} last />
      </MenuGroup>
    </>
  );
}
