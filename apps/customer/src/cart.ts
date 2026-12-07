import { useEffect, useMemo, useReducer, useRef } from 'react';
import type { MenuItemDto, RestaurantDetail, RestaurantSummary } from '@uff/shared';
import { loadCart, saveCart } from './storage';

export interface CartLine {
  item: MenuItemDto;
  quantity: number;
}

export interface CartState {
  restaurant: RestaurantSummary | null;
  lines: CartLine[];
}

type Action =
  | { type: 'add'; restaurant: RestaurantSummary; item: MenuItemDto; quantity?: number }
  | { type: 'remove'; itemId: string }
  | { type: 'delete'; itemId: string }
  | { type: 'restore'; state: CartState }
  | { type: 'sync'; detail: RestaurantDetail }
  | { type: 'clear' };

const empty: CartState = { restaurant: null, lines: [] };

/** Bir üründen sepete en fazla bu kadar eklenebilir (API sınırı) */
export const MAX_QUANTITY = 50;

/** Sepet tek restorana aittir; başka restorandan ürün eklenirse sepet yenilenir. */
export function cartReducer(state: CartState, action: Action): CartState {
  switch (action.type) {
    case 'add': {
      const base = state.restaurant?.id === action.restaurant.id ? state : empty;
      const by = action.quantity ?? 1;
      const existing = base.lines.find((l) => l.item.id === action.item.id);
      const lines = existing
        ? base.lines.map((l) =>
            l.item.id === action.item.id
              ? { ...l, quantity: Math.min(MAX_QUANTITY, l.quantity + by) }
              : l,
          )
        : [...base.lines, { item: action.item, quantity: Math.min(MAX_QUANTITY, by) }];
      return { restaurant: action.restaurant, lines };
    }
    case 'remove':
    case 'delete': {
      const lines = state.lines
        .map((l) =>
          l.item.id === action.itemId
            ? { ...l, quantity: action.type === 'delete' ? 0 : l.quantity - 1 }
            : l,
        )
        .filter((l) => l.quantity > 0);
      return lines.length ? { ...state, lines } : empty;
    }
    case 'sync': {
      // Sepetteki fiyatları ve ürünleri restoranın güncel menüsüyle eşitle
      if (state.restaurant?.id !== action.detail.id) return state;
      const current = new Map(
        action.detail.categories.flatMap((c) => c.items).map((i) => [i.id, i] as const),
      );
      const lines = state.lines.flatMap((l) => {
        const item = current.get(l.item.id);
        return item?.available ? [{ ...l, item }] : [];
      });
      const { categories: _c, ...restaurant } = action.detail;
      return lines.length ? { restaurant, lines } : empty;
    }
    case 'restore':
      return action.state.lines.length ? action.state : empty;
    case 'clear':
      return empty;
  }
}

export function useCart() {
  const [state, dispatch] = useReducer(cartReducer, empty);
  const restored = useRef(false);

  // Uygulama kapanıp açılınca sepet kaybolmasın
  useEffect(() => {
    void loadCart().then((saved) => {
      if (saved?.restaurant && saved.lines?.length) dispatch({ type: 'restore', state: saved });
      restored.current = true;
    });
  }, []);
  useEffect(() => {
    if (restored.current) void saveCart(state);
  }, [state]);

  const totals = useMemo(() => {
    const subtotal = state.lines.reduce((s, l) => s + l.item.price * l.quantity, 0);
    const count = state.lines.reduce((s, l) => s + l.quantity, 0);
    const deliveryFee = state.restaurant?.deliveryFee ?? 0;
    return { subtotal, count, deliveryFee, total: subtotal + deliveryFee };
  }, [state]);

  return {
    ...state,
    ...totals,
    quantityOf: (itemId: string) => state.lines.find((l) => l.item.id === itemId)?.quantity ?? 0,
    add: (restaurant: RestaurantSummary, item: MenuItemDto, quantity?: number) =>
      dispatch({ type: 'add', restaurant, item, quantity }),
    remove: (itemId: string) => dispatch({ type: 'remove', itemId }),
    deleteLine: (itemId: string) => dispatch({ type: 'delete', itemId }),
    clear: () => dispatch({ type: 'clear' }),
    sync: (detail: RestaurantDetail) => dispatch({ type: 'sync', detail }),
  };
}

export type Cart = ReturnType<typeof useCart>;
