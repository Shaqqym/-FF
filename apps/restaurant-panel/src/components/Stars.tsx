/** 1-5 yıldız gösterimi */
export function Stars({ value, label }: { value: number; label?: string }) {
  const full = Math.round(value);
  return (
    <span className="stars" aria-label={`${label ? `${label}: ` : ""}5 üzerinden ${value}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= full ? "" : "off"}>
          ★
        </span>
      ))}
    </span>
  );
}
