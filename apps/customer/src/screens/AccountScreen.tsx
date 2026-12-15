import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { api } from '../api';
import { Button, SecondaryButton } from '../components';
import { useSession } from '../session';
import { ui } from '../theme';
import { AddressBook } from './Addresses';
import { AuthForm } from './AuthForm';
import { KvkkModal } from './Kvkk';
import { WebFooter } from '../WebFooter';

export function AccountScreen({ onHelp }: { onHelp: () => void }) {
  const { customer, setCustomer, signOut } = useSession();
  const [name, setName] = useState(customer?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [showKvkk, setShowKvkk] = useState(false);

  useEffect(() => {
    setName(customer?.name ?? '');
  }, [customer]);

  if (!customer) {
    return (
      <ScrollView
        style={ui.screen}
        contentContainerStyle={{ padding: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        <AuthForm intro="Siparişlerini takip etmek ve adreslerini hatırlamak için giriş yap." />
        <Pressable onPress={onHelp} style={[ui.card, { gap: 2, marginTop: 16 }]}>
          <Text style={{ fontWeight: '700' }}>💬 Yardım ve sık sorulanlar ›</Text>
        </Pressable>
        <WebFooter />
      </ScrollView>
    );
  }

  async function saveName() {
    setMessage(null);
    if (name.trim().length < 2) return setMessage('Adınızı yazın');
    setSaving(true);
    try {
      setCustomer(await api.updateMe(name.trim()));
      setMessage('Kaydedildi');
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={{ padding: 16, gap: 16 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={ui.title}>Hesabım</Text>

      <View style={[ui.card, { gap: 8 }]}>
        <Text style={ui.muted}>Telefon</Text>
        <Text style={{ fontWeight: '600', fontSize: 16 }}>{customer.phone}</Text>
        <Text style={[ui.muted, { marginTop: 8 }]}>Ad soyad</Text>
        <TextInput style={ui.input} value={name} onChangeText={setName} autoComplete="name" />
        {message ? <Text style={ui.muted}>{message}</Text> : null}
        <Button
          label="Kaydet"
          onPress={() => void saveName()}
          loading={saving}
          disabled={name.trim() === (customer.name ?? '')}
        />
      </View>

      <AddressBook />

      <Pressable onPress={onHelp} style={[ui.card, { gap: 2 }]}>
        <Text style={{ fontWeight: '700' }}>💬 Yardım ve şikayet merkezi ›</Text>
        <Text style={ui.muted}>Sorun bildir, şikayet ya da önerini ilet, sık sorulanlara bak</Text>
      </Pressable>

      <Pressable onPress={() => setShowKvkk(true)} style={[ui.card, { gap: 2 }]}>
        <Text style={{ fontWeight: '700' }}>🔒 KVKK Aydınlatma Metni ›</Text>
        <Text style={ui.muted}>
          {customer.kvkkAcceptedAt
            ? `Onayladın: ${new Date(customer.kvkkAcceptedAt).toLocaleDateString('tr-TR')}`
            : 'Kişisel verilerinin nasıl işlendiği'}
        </Text>
      </Pressable>
      <KvkkModal visible={showKvkk} onClose={() => setShowKvkk(false)} />

      <SecondaryButton label="Çıkış yap" danger onPress={() => void signOut()} />
      <WebFooter />
    </ScrollView>
  );
}
