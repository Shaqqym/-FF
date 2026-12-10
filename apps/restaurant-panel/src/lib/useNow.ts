"use client";

import { useEffect, useState } from "react";

/** "x dk önce" yazıları ve geri sayımlar için düzenli güncellenen zaman (varsayılan 30 sn) */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
