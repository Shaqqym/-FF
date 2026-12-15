import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '../Text';
import { ADDRESS_LABELS, type AddressDto } from '@uff/shared';
import { api } from '../api';
import { AreaPicker, useArea } from '../area';
import { Button, Chip, Header, SecondaryButton } from '../components';
import { useSession } from '../session';
import { loadAddresses } from '../storage';
import { colors, ui } from '../theme';

let importTried = false;

/** Hesaptaki kayıtlı adresler (girişli müşteri). İlk açılışta cihazdaki eski adresler hesaba taşınır. */
export function useAddresses() {
  const { customer } = useSession();
  const { area } = useArea();
  const [list, setList] = useState<AddressDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!customer) return setList([]);
    try {
      let rows = await api.addresses();
      // Eski sürümde adresler cihazda tutuluyordu: mahalle seçiliyse hesaba aktar
      if (!rows.length && !importTried && area) {
        importTried = true;
        const local = (await loadAddresses()).filter((a) => a.trim().length >= 10).slice(0, 3);
        for (const [i, address] of local.entries())
          await api
            .addAddress({ label: i === 0 ? 'Ev' : `Adres ${i + 1}`, area, address })
            .catch(() => undefined);
        if (local.length) rows = await api.addresses();
      }
      setList(rows);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setList((l) => l ?? []);
    }
  }, [customer, area]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { list, error, reload, setList };
}

/** Adres ekleme / düzenleme penceresi */
export function AddressForm({
  visible,
  initial,
  onClose,
  onSaved,
}: {
  visible: boolean;
  initial?: AddressDto | null;
  onClose: () => void;
  onSaved: (a: AddressDto) => void;
}) {
  const { area: currentArea } = useArea();
  const [label, setLabel] = useState('Ev');
  const [area, setArea] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setLabel(initial?.label ?? 'Ev');
    setArea(initial?.area ?? currentArea);
    setAddress(initial?.address ?? '');
    setError(null);
  }, [visible, initial, currentArea]);

  async function save() {
    setError(null);
    if (!label.trim()) return setError('Adrese bir ad ver (Ev, İş…)');
    if (!area) return setError('Mahalleni seç');
    if (address.trim().length < 10) return setError('Açık adresi biraz daha ayrıntılı yaz');
    setBusy(true);
    try {
      const body = { label: label.trim(), area, address: address.trim() };
      onSaved(initial ? await api.updateAddress(initial.id, body) : await api.addAddress(body));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={ui.screen}>
        <Header title={initial ? 'Adresi düzenle' : 'Yeni adres'} onBack={onClose} />
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
          <Text style={ui.muted}>Adres adı</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ADDRESS_LABELS.map((l) => (
              <Chip key={l} label={l} active={label === l} onPress={() => setLabel(l)} />
            ))}
          </View>
          {!(ADDRESS_LABELS as readonly string[]).includes(label) || label === 'Diğer' ? (
            <TextInput
              style={ui.input}
              value={label === 'Diğer' ? '' : label}
              onChangeText={setLabel}
              placeholder="ör. Annemin evi"
              maxLength={30}
            />
          ) : null}
          <Pressable
            onPress={() => setPicking(true)}
            style={[ui.card, { paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={ui.muted}>Mahalle</Text>
              <Text style={{ fontWeight: '700' }}>{area ?? 'Mahalleni seç'}</Text>
            </View>
            <Text style={{ color: colors.brand, fontWeight: '700' }}>Seç</Text>
          </Pressable>
          <AreaPicker visible={picking} onClose={() => setPicking(false)} onPick={setArea} selected={area} />
          <TextInput
            style={[ui.input, { minHeight: 90, textAlignVertical: 'top' }]}
            placeholder="Açık adres (sokak, bina no, kat, daire, tarif)"
            value={address}
            onChangeText={setAddress}
            multiline
            maxLength={300}
          />
          {error ? <Text style={ui.error}>{error}</Text> : null}
          <Button label="Kaydet" loading={busy} onPress={() => void save()} />
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Hesabım: kayıtlı adresleri yönet */
export function AddressBook() {
  const { list, error, reload } = useAddresses();
  const [editing, setEditing] = useState<AddressDto | null | 'new'>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function remove(a: AddressDto) {
    setBusyId(a.id);
    await api.deleteAddress(a.id).catch(() => undefined);
    await reload();
    setBusyId(null);
  }

  return (
    <View style={[ui.card, { gap: 8 }]}>
      <Text style={ui.h2}>Adreslerim</Text>
      {error ? <Text style={ui.error}>{error}</Text> : null}
      {list?.length ? (
        list.map((a) => (
          <View
            key={a.id}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700' }}>📍 {a.label}</Text>
              <Text style={ui.muted}>
                {a.area}, {a.address}
              </Text>
            </View>
            <Pressable onPress={() => setEditing(a)} hitSlop={8}>
              <Text style={{ color: colors.brand, fontWeight: '700' }}>Düzenle</Text>
            </Pressable>
            <Pressable onPress={() => void remove(a)} hitSlop={8} disabled={busyId === a.id}>
              <Text style={{ color: colors.danger, fontWeight: '700' }}>Sil</Text>
            </Pressable>
          </View>
        ))
      ) : (
        <Text style={ui.muted}>Henüz kayıtlı adresin yok. Ev, iş gibi birden çok adres ekleyebilirsin.</Text>
      )}
      <SecondaryButton label="＋ Yeni adres ekle" onPress={() => setEditing('new')} />
      <AddressForm
        visible={editing !== null}
        initial={editing === 'new' ? null : editing}
        onClose={() => setEditing(null)}
        onSaved={() => void reload()}
      />
    </View>
  );
}
