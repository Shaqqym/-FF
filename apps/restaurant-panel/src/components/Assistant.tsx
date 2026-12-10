"use client";

import { useEffect, useRef, useState } from "react";
import type { AssistantMessage, AssistantRequest, AssistantStatus } from "@uff/shared";
import { api } from "@/lib/api";
import { prepareImage } from "@/lib/image";
import { usePanel } from "./PanelProvider";

interface ChatEntry extends AssistantMessage {
  actions?: string[];
  imageName?: string;
}

const SUGGESTIONS = [
  "Bu hafta en çok hangi ürün sattı?",
  "Bugün kaç sipariş teslim ettik, ciro ne kadar?",
  "Ayran bitti, satışa kapat",
  "Menümdeki tüm içeceklerin fiyatını 5 TL artır",
  "Son yorumları özetle, şikâyet var mı?",
];

const storageKey = (id: string) => `uff:assistant:${id}`;

async function toBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Yapay zeka asistanı: menüye toplu ürün ekleme, satış soruları, ürün kapatma. */
export function Assistant() {
  const { restaurant, setRestaurant } = usePanel();
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [chat, setChat] = useState<ChatEntry[]>([]);
  const [text, setText] = useState("");
  const [image, setImage] = useState<{ blob: Blob; name: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.assistantStatus(restaurant.id).then(setStatus, (e: Error) => setError(e.message));
    let saved: ChatEntry[] = [];
    try {
      saved = JSON.parse(sessionStorage.getItem(storageKey(restaurant.id)) ?? "[]") as ChatEntry[];
    } catch {
      /* boş sohbet */
    }
    void Promise.resolve().then(() => setChat(saved));
  }, [restaurant.id]);

  useEffect(() => {
    sessionStorage.setItem(storageKey(restaurant.id), JSON.stringify(chat.slice(-30)));
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat, restaurant.id]);

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const blob = await prepareImage(file, 1600);
      setImage({ blob, name: file.name, url: URL.createObjectURL(blob) });
      if (!text.trim()) setText("Bu menüdeki tüm ürünleri fiyatlarıyla menüme ekle.");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function send(message = text) {
    const content = message.trim();
    if (!content || busy) return;
    const next: ChatEntry[] = [...chat, { role: "user", content, imageName: image?.name }];
    setChat(next);
    setText("");
    setBusy(true);
    setError(null);
    try {
      const request: AssistantRequest = {
        // Son 20 mesaj yeterli; fotoğraf yalnızca bu mesajla gider
        messages: next.slice(-20).map(({ role, content }) => ({ role, content })),
        image: image ? { mediaType: "image/jpeg", data: await toBase64(image.blob) } : null,
      };
      const res = await api.assistant(restaurant.id, request);
      setChat((c) => [...c, { role: "assistant", content: res.reply, actions: res.actions }]);
      setImage(null);
      if (res.menuChanged) api.restaurant(restaurant.id).then(setRestaurant, () => undefined);
    } catch (e) {
      setError((e as Error).message);
      // Gönderilemeyen mesajı geri koy
      setChat(chat);
      setText(content);
    } finally {
      setBusy(false);
    }
  }

  const disabled = status !== null && !status.enabled;

  return (
    <>
      <div className="page-head row">
        <div>
          <h1>Yapay zeka asistanı</h1>
          <p className="muted">
            Menünüzü yazın ya da fotoğrafını yükleyin, ürünleri sizin yerinize eklesin. Satışlarınızı sorun, &quot;şu
            ürün bitti, kapat&quot; deyin.
          </p>
        </div>
        {chat.length ? (
          <button className="link" onClick={() => setChat([])}>
            Yeni sohbet
          </button>
        ) : null}
      </div>

      {disabled ? (
        <div className="card">
          <h2>Asistan henüz açılmadı</h2>
          <p className="muted">
            Asistanın çalışması için sunucuya bir yapay zeka anahtarı (ANTHROPIC_API_KEY) eklenmesi gerekiyor. Anahtar
            eklenince bu sayfa kendiliğinden çalışır.
          </p>
        </div>
      ) : null}

      <div className="chat">
        {chat.length === 0 && !disabled ? (
          <div className="card">
            <h2>Neler yapabilirim?</h2>
            <ul className="kv" style={{ listStyle: "disc", paddingLeft: 18 }}>
              <li>Menü metnini yapıştırın ya da menü fotoğrafı yükleyin: tüm ürünleri fiyatlarıyla eklerim.</li>
              <li>&quot;Bu ay en çok ne sattı?&quot;, &quot;En yoğun saatimiz hangisi?&quot; gibi soruları yanıtlarım.</li>
              <li>&quot;Künefe bitti, kapat&quot;, &quot;Lahmacunu 60 TL yap&quot; gibi komutları uygularım.</li>
              <li>Restoranı yoğun moda alabilir, siparişe açıp kapatabilirim.</li>
            </ul>
          </div>
        ) : null}
        {chat.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.imageName ? <div className="small">📷 {m.imageName}</div> : null}
            {m.content}
            {m.actions?.length ? (
              <div className="actions-done">
                {m.actions.map((a) => (
                  <span key={a}>✓ {a}</span>
                ))}
              </div>
            ) : null}
          </div>
        ))}
        {busy ? <div className="bubble assistant muted">Düşünüyor…</div> : null}
        <div ref={bottom} />
      </div>

      {!disabled ? (
        <div className="composer">
          {chat.length === 0 ? (
            <div className="suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => void send(s)} disabled={busy}>
                  {s}
                </button>
              ))}
            </div>
          ) : null}
          {image ? (
            <div className="attached">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.url} alt="" />
              <span>{image.name}</span>
              <button className="link danger" onClick={() => setImage(null)}>
                Kaldır
              </button>
            </div>
          ) : null}
          {error ? <p className="error">{error}</p> : null}
          <div className="composer-row">
            <button
              className="secondary-btn"
              onClick={() => fileInput.current?.click()}
              disabled={busy}
              title="Menü fotoğrafı ekle"
            >
              📷
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                void pickImage(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Mesajınızı yazın ya da menünüzü yapıştırın (Enter: gönder, Shift+Enter: yeni satır)"
            />
            <button className="primary" onClick={() => void send()} disabled={busy || !text.trim()}>
              Gönder
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
