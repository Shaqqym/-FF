import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text, TextInput } from '../Text';
import {
  HELP_FAQ,
  SUPPORT_CATEGORY_LABELS_TR,
  SUPPORT_STATUS_LABELS_TR,
  type OrderDto,
  type SupportCategory,
  type SupportTicketDto,
} from '@uff/shared';
import { api } from '../api';
import { Button, Chip, Header } from '../components';
import { formatOrderTime } from '../format';
import { useSession } from '../session';
import { colors, ui } from '../theme';
import { AuthForm } from './AuthForm';

const CATEGORIES = Object.keys(SUPPORT_CATEGORY_LABELS_TR) as SupportCategory[];

/**
 * Yardım ve şikayet merkezi: sık sorulanlar, talep/şikayet oluşturma ve
 * ÜFF ekibinin yanıtları. Siparişten açılırsa sipariş talebe bağlanır.
 */
export function HelpCenterScreen({
  onBack,
  orders,
  orderId,
}: {
  onBack: () => void;
  /** Talebe bağlanabilecek son siparişler */
  orders: OrderDto[];
  orderId?: string;
}) {
  const { customer } = useSession();
  const [tickets, setTickets] = useState<SupportTicketDto[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [writing, setWriting] = useState(!!orderId);
  const [category, setCategory] = useState<SupportCategory | null>(orderId ? null : null);
  const [selectedOrder, setSelectedOrder] = useState<string | null>(orderId ?? null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const load = () => {
    if (!customer) return;
    setLoading(true);
    api
      .supportTickets()
      .then(setTickets)
      .catch(() => setTickets([]))
      .finally(() => setLoading(false));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [customer?.id]);

  async function submit() {
    setError(null);
    if (!category) return setError('Konu seç');
    if (message.trim().length < 10) return setError('Sorununu biraz daha ayrıntılı yaz (en az 10 karakter)');
    setBusy(true);
    try {
      const t = await api.createTicket({ category, message: message.trim(), orderId: selectedOrder });
      setTickets((l) => [t, ...(l ?? [])]);
      setSent(`Talebin alındı (no: ${t.code}). ÜFF ekibi en kısa sürede yanıtlayacak; yanıt gelince bildirim alırsın.`);
      setWriting(false);
      setMessage('');
      setCategory(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const recentOrders = orders.slice(0, 5);

  return (
    <View style={ui.screen}>
      <Header title="Yardım ve şikayet" onBack={onBack} />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <View style={[ui.card, { backgroundColor: colors.brand, borderColor: colors.brand, gap: 4 }]}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18 }}>Sana nasıl yardım edebiliriz? 💬</Text>
          <Text style={{ color: colors.onBrandMuted }}>
            Memnuniyetin bizim için önemli. Siparişinle ilgili bir sorun, bir şikayet ya da önerin varsa yaz; ÜFF ekibi
            okuyup yanıtlar.
          </Text>
        </View>

        {sent ? <Text style={[ui.card, { color: colors.success, fontWeight: '600' }]}>{sent}</Text> : null}

        {!customer ? (
          <AuthForm intro="Talep oluşturmak ve yanıtları görmek için giriş yap." />
        ) : writing ? (
          <View style={[ui.card, { gap: 10 }]}>
            <Text style={ui.h2}>Yeni talep / şikayet</Text>
            <Text style={ui.muted}>Konu</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {CATEGORIES.map((c) => (
                <Chip key={c} label={SUPPORT_CATEGORY_LABELS_TR[c]} active={category === c} onPress={() => setCategory(c)} />
              ))}
            </View>
            {recentOrders.length ? (
              <>
                <Text style={ui.muted}>Hangi sipariş? (isteğe bağlı)</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Chip label="Siparişle ilgili değil" active={!selectedOrder} onPress={() => setSelectedOrder(null)} />
                  {recentOrders.map((o) => (
                    <Chip
                      key={o.id}
                      label={`${o.restaurant.name} · #${o.code}`}
                      active={selectedOrder === o.id}
                      onPress={() => setSelectedOrder(o.id)}
                    />
                  ))}
                </View>
              </>
            ) : null}
            <TextInput
              style={[ui.input, { minHeight: 110, textAlignVertical: 'top' }]}
              placeholder="Ne oldu? Ayrıntılı yazarsan daha hızlı çözeriz."
              value={message}
              onChangeText={setMessage}
              multiline
              maxLength={1500}
            />
            {error ? <Text style={ui.error}>{error}</Text> : null}
            <Button label="Gönder" loading={busy} onPress={() => void submit()} />
            <Pressable onPress={() => setWriting(false)} style={{ alignItems: 'center' }}>
              <Text style={{ color: colors.muted, fontWeight: '700' }}>Vazgeç</Text>
            </Pressable>
          </View>
        ) : (
          <Button label="✍️ Talep / şikayet oluştur" onPress={() => setWriting(true)} />
        )}

        {tickets?.length ? (
          <View style={{ gap: 8 }}>
            <Text style={ui.h2}>Taleplerim</Text>
            {tickets.map((t) => (
              <View key={t.id} style={[ui.card, { gap: 6 }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ fontWeight: '700', flex: 1 }}>{SUPPORT_CATEGORY_LABELS_TR[t.category]}</Text>
                  <Text style={{ fontWeight: '700', color: t.status === 'OPEN' ? '#f79009' : colors.success }}>
                    {SUPPORT_STATUS_LABELS_TR[t.status]}
                  </Text>
                </View>
                <Text style={ui.muted}>
                  #{t.code} · {formatOrderTime(t.createdAt)}
                  {t.order ? ` · ${t.order.restaurantName} #${t.order.code}` : ''}
                </Text>
                <Text>{t.message}</Text>
                {t.reply ? (
                  <View style={{ backgroundColor: colors.brandSoft, borderRadius: 10, padding: 10 }}>
                    <Text style={{ fontWeight: '700' }}>ÜFF Destek</Text>
                    <Text>{t.reply}</Text>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        <View style={{ gap: 8 }}>
          <Text style={ui.h2}>Sık sorulanlar</Text>
          {HELP_FAQ.map((f, i) => (
            <Pressable key={i} onPress={() => setOpenFaq(openFaq === i ? null : i)} style={[ui.card, { gap: 6 }]}>
              <Text style={{ fontWeight: '700' }}>
                {openFaq === i ? '▾' : '▸'} {f.q}
              </Text>
              {openFaq === i ? <Text style={ui.muted}>{f.a}</Text> : null}
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
