import type { AdminRestaurantRow } from "@uff/shared";

/** Açık / Kapalı + çalışma saati uyarısı (saat içinde ama kapalı, ya da tersi) */
export function OpenBadge({ r }: { r: AdminRestaurantRow }) {
  if (r.status === "deleted") return <span className="badge danger">🗑 Silindi</span>;
  if (r.status === "suspended")
    return (
      <span className="badge danger" title={r.suspendReason ?? undefined}>
        ⛔ ÜFF kapattı
      </span>
    );
  const mismatch = r.withinHoursNow !== null && r.withinHoursNow !== r.isOpen;
  return (
    <span className="badge-wrap">
      <span className={`badge ${r.isOpen ? "ok" : "off"}`}>{r.isOpen ? "● Açık" : "○ Kapalı"}</span>
      {r.busyExtraMinutes ? <span className="badge warn">Yoğun +{r.busyExtraMinutes} dk</span> : null}
      {mismatch ? (
        <span className="badge warn" title="Panel durumu çalışma saatleriyle uyuşmuyor">
          ⚠ {r.withinHoursNow ? "Saat içinde ama kapalı" : "Saat dışında açık"}
        </span>
      ) : null}
    </span>
  );
}

export function Rating({ r }: { r: AdminRestaurantRow }) {
  if (r.rating.average == null) return <span className="muted">–</span>;
  return (
    <span>
      ★ {r.rating.average.toLocaleString("tr-TR")} <span className="muted small">({r.rating.count})</span>
    </span>
  );
}
