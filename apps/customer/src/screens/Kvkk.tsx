import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from '../Text';
import { KVKK_TEXT, KVKK_VERSION } from '@uff/shared';
import { api } from '../api';
import { Button, Header, SecondaryButton } from '../components';
import { useSession } from '../session';
import { colors, ui } from '../theme';

/** KVKK aydınlatma metninin kendisi */
export function KvkkBody() {
  return (
    <View style={{ gap: 12 }}>
      <Text style={ui.h2}>{KVKK_TEXT.title}</Text>
      {KVKK_TEXT.draftNotice ? (
        <Text style={[ui.muted, { fontStyle: 'italic' }]}>{KVKK_TEXT.draftNotice}</Text>
      ) : null}
      {KVKK_TEXT.sections.map((s) => (
        <View key={s.heading} style={{ gap: 4 }}>
          <Text style={{ fontWeight: '700' }}>{s.heading}</Text>
          <Text style={{ color: colors.text, lineHeight: 20 }}>{s.body}</Text>
        </View>
      ))}
    </View>
  );
}

/** Metni tam ekran gösteren pencere (kayıt formu ve Hesabım'dan açılır) */
export function KvkkModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={ui.screen}>
        <Header title="KVKK Aydınlatma Metni" onBack={onClose} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <KvkkBody />
          <View style={{ height: 16 }} />
          <Button label="Kapat" onPress={onClose} />
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Onay kutusu: kare + yazı */
export function CheckRow({
  checked,
  onToggle,
  children,
}: {
  checked: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 5,
          borderWidth: 2,
          marginTop: 1,
          borderColor: checked ? colors.brand : colors.muted,
          backgroundColor: checked ? colors.brand : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>✓</Text> : null}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </Pressable>
  );
}

/**
 * Giriş yapmış ama güncel KVKK metnini onaylamamış müşteriye (eski sürümden
 * gelenler ya da metin değiştiğinde) uygulama açılınca gösterilir.
 */
export function KvkkGate() {
  const { setCustomer, signOut } = useSession();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      setCustomer(await api.acceptKvkk(KVKK_VERSION));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={ui.screen}>
      <Header title="Kişisel verilerin" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
        <Text style={ui.muted}>
          {"ÜFF'i kullanmaya devam etmek için kişisel verilerinin nasıl işlendiğini anlatan metni okuyup onaylaman gerekiyor."}
        </Text>
        <View style={ui.card}>
          <KvkkBody />
        </View>
        <CheckRow checked={checked} onToggle={() => setChecked((v) => !v)}>
          <Text>{KVKK_TEXT.consentLabel}</Text>
        </CheckRow>
        {error ? <Text style={ui.error}>{error}</Text> : null}
        <Button label="Onaylıyorum" onPress={() => void accept()} loading={busy} disabled={!checked} />
        <SecondaryButton label="Çıkış yap" danger onPress={() => void signOut()} />
      </ScrollView>
    </View>
  );
}
