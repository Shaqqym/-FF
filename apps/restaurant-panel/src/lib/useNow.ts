"use client";

import { useEffect, useState } from "react";

/** "x dk önce" yazıları için yarım dakikada bir güncellenen zaman */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
