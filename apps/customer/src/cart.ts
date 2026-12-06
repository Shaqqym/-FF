import { useMemo, useReducer } from 'react';
import type { MenuItemDto, RestaurantSummary } from '@uff/shared';

export interface CartLine {
  item: MenuItemDto;
  quantity: number;
}

export interface CartState {
  restaurant: RestaurantSummary | null;
  lines: CartLine[];
}

type Action =
  | { type: 'add'; restaurant: RestaurantSummary; item: MenuItemDto }
  | { type: 'remove'; itemId: string }
  | { type: 'clear' };

const empty: CartState = { restaurant: null, lines: [] };

/** Sepet tek restorana aittir; başka restorandan ürün eklenirse sepet yenilenir. */
function reducer(state: CartState, action: Action): CartState {
  switch (action.type) {
    case 'add': {
      const base = state.restaurant?.id === action.restaurant.id ? state : empty;
      const existing = base.lines.find((l) => l.item.id === action.item.id);
      const lines = existing
        ? base.lines.map((l) =>
            l.item.id === action.item.id ? { ...l, quantity: l.quantity + 1 } : l,
          )
        : [...base.lines, { item: action.item, quantity: 1 }];
      return { restaurant: action.restaurant, lines };
    }
    case 'remove': {
      const lines = state.lines
        .map((l) => (l.item.id === action.itemId ? { ...l, quantity: l.quantity - 1 } : l))
        .filter((l) => l.quantity > 0);
      return lines.length ? { ...state, lines } : empty;
    }
    case 'clear':
      return empty;
  }
}

export function useCart() {
  const [state, dispatch] = useReducer(reducer, empty);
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
    add: (restaurant: RestaurantSummary, item: MenuItemDto) =>
      dispatch({ type: 'add', restaurant, item }),
    remove: (itemId: string) => dispatch({ type: 'remove', itemId }),
    clear: () => dispatch({ type: 'clear' }),
  };
}

export type Cart = ReturnType<typeof useCart>;
