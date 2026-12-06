"use client";

import { useEffect, useState } from "react";
import type { RestaurantSummary } from "@uff/shared";
import { api } from "@/lib/api";
import { OrdersBoard } from "./OrdersBoard";
import { RestaurantPicker } from "./RestaurantPicker";

const STORAGE_KEY = "uff:restaurantId";

export function Panel() {
  const [restaurant, setRestaurant] = useState<RestaurantSummary | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    const load = saved
      ? api.restaurant(saved).catch(() => {
          localStorage.removeItem(STORAGE_KEY);
          return null;
        })
      : Promise.resolve(null);
    void load.then((r) => {
      setRestaurant(r);
      setReady(true);
    });
  }, []);

  if (!ready) return <main className="container narrow muted">Yükleniyor…</main>;

  if (!restaurant) {
    return (
      <RestaurantPicker
        onPick={(r) => {
          localStorage.setItem(STORAGE_KEY, r.id);
          setRestaurant(r);
        }}
      />
    );
  }

  return (
    <OrdersBoard
      key={restaurant.id}
      restaurant={restaurant}
      onSwitch={() => {
        localStorage.removeItem(STORAGE_KEY);
        setRestaurant(null);
      }}
    />
  );
}
