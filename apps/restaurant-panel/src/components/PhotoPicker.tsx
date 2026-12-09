"use client";

import { useRef, useState } from "react";
import { photoUrl } from "@/lib/api";
import { prepareImage } from "@/lib/image";

/**
 * Fotoğraf seç / değiştir / kaldır. Seçilen dosya küçültülüp hemen yüklenir.
 * variant="cover": geniş kapak, "thumb": menü satırındaki küçük kare.
 */
export function PhotoPicker({
  url,
  onUpload,
  onRemove,
  variant,
  alt,
}: {
  url: string | null;
  onUpload: (blob: Blob) => Promise<unknown>;
  onRemove?: () => Promise<unknown>;
  variant: "cover" | "thumb";
  alt: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const src = photoUrl(url);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await onUpload(await prepareImage(file));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    if (!onRemove || !confirm("Fotoğraf kaldırılsın mı?")) return;
    setBusy(true);
    setError(null);
    try {
      await onRemove();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const fileInput = (
    <input
      ref={input}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      hidden
      onChange={(e) => void pick(e.target.files?.[0])}
    />
  );

  if (variant === "thumb")
    return (
      <button
        type="button"
        className={`photo-thumb ${src ? "" : "empty"}`}
        onClick={() => input.current?.click()}
        disabled={busy}
        title={error ?? (src ? "Fotoğrafı değiştir" : "Fotoğraf ekle")}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- API'den gelen fotoğraf */}
        {src ? <img src={src} alt={alt} /> : <span>{busy ? "…" : "+ Foto"}</span>}
        {busy && src ? <span className="photo-busy">…</span> : null}
        {error ? <span className="photo-error">!</span> : null}
        {fileInput}
      </button>
    );

  return (
    <div className="photo-cover">
      <div className={`photo-cover-frame ${src ? "" : "empty"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- API'den gelen fotoğraf */}
        {src ? <img src={src} alt={alt} /> : <span className="muted">Henüz fotoğraf yok</span>}
      </div>
      <div className="photo-actions">
        <button type="button" className="primary" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? "Yükleniyor…" : src ? "Fotoğrafı değiştir" : "Fotoğraf yükle"}
        </button>
        {src && onRemove ? (
          <button type="button" className="link danger" onClick={() => void remove()} disabled={busy}>
            Kaldır
          </button>
        ) : null}
        {error ? <span className="error">{error}</span> : null}
      </div>
      {fileInput}
    </div>
  );
}
