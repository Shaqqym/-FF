import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { Text, TextInput } from './Text';
import { ALL_DELIVERY_AREAS, DELIVERY_AREA_GROUPS, isDeliveryArea } from '@uff/shared';
import { Header } from './components';
import { loadArea, saveArea } from './storage';
import { colors, ui } from './theme';

interface AreaValue {
  /** Seçili teslimat mahallesi (DELIVERY_AREA_GROUPS içinden) */
  area: string | null;
  setArea: (area: string) => void;
}

const AreaContext = createContext<AreaValue | null>(null);

/** Teslimat mahallesi: cihazda saklanır, liste ve sepet aynı seçimi kullanır. */
export function AreaProvider({ children }: { children: ReactNode }) {
  const [area, setAreaState] = useState<string | null>(null);
  useEffect(() => {
    void loadArea().then((a) => a && isDeliveryArea(a) && setAreaState(a));
  }, []);
  const value = useMemo<AreaValue>(
    () => ({
      area,
      setArea: (a) => {
        setAreaState(a);
        void saveArea(a);
      },
    }),
    [area],
  );
  return <AreaContext.Provider value={value}>{children}</AreaContext.Provider>;
}

export function useArea() {
  const v = useContext(AreaContext);
  if (!v) throw new Error('AreaProvider eksik');
  return v;
}

const fold = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i');

/** Mahalle seçme penceresi */
export function AreaPicker({
  visible,
  onClose,
  onPick,
  selected,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (area: string) => void;
  selected: string | null;
}) {
  const [query, setQuery] = useState('');
  const groupOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of DELIVERY_AREA_GROUPS) for (const a of g.areas) m.set(a, g.label);
    return m;
  }, []);
  const q = fold(query.trim());
  const list = ALL_DELIVERY_AREAS.filter((a) => !q || fold(a).includes(q));

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={ui.screen}>
        <Header title="Teslimat mahallen" onBack={onClose} />
        <View style={{ padding: 16, paddingBottom: 8 }}>
          <TextInput
            style={ui.input}
            placeholder="Mahalle ya da ilçe ara"
            value={query}
            onChangeText={setQuery}
            autoFocus
          />
        </View>
        <FlatList
          data={list}
          keyExtractor={(a) => a}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
          renderItem={({ item, index }) => {
            const group = groupOf.get(item);
            const showGroup = index === 0 || groupOf.get(list[index - 1]!) !== group;
            return (
              <View>
                {showGroup ? (
                  <Text style={[ui.muted, { fontWeight: '700', marginTop: 12, marginBottom: 4 }]}>
                    {group}
                  </Text>
                ) : null}
                <Pressable
                  onPress={() => {
                    onPick(item);
                    onClose();
                  }}
                  style={{
                    paddingVertical: 12,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text style={item === selected ? { fontWeight: '700', color: colors.brand } : undefined}>
                    {item}
                  </Text>
                  {item === selected ? <Text style={{ color: colors.brand }}>✓</Text> : null}
                </Pressable>
              </View>
            );
          }}
          ListEmptyComponent={<Text style={ui.muted}>Bulunamadı.</Text>}
        />
      </View>
    </Modal>
  );
}
