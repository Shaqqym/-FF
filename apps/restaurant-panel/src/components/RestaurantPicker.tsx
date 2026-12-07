"use client";

import { useEffect, useState } from "react";
import type { RestaurantSummary } from "@uff/shared";
import { api } from "@/lib/api";
import { BRAND } from "@/lib/format";

/** Giriş sistemi gelene kadar geçici: panelin hangi restoran için açılacağını seçer. */
export function RestaurantPicker({ onPick }: { onPick: (r: RestaurantSummary) => void }) {
  const [list, setList] = useState<RestaurantSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.restaurants().then(setList, (e: Error) => setError(e.message));
  }, []);

  return (
    <main className="container narrow">
      <h1>{BRAND}</h1>
      <p className="muted">Restoran paneli</p>
      <p className="muted">Restoranını seç. (Şifreyle giriş bir sonraki adımda gelecek.)</p>
      {error ? <p className="error">{error}</p> : null}
      {!list && !error ? <p className="muted">Yükleniyor…</p> : null}
      <div className="stack">
        {list?.map((r) => (
          <button key={r.id} className="pick" onClick={() => onPick(r)}>
            <strong>{r.name}</strong>
            <span className="muted">{r.address}</span>
          </button>
        ))}
      </div>
    </main>
  );
}
