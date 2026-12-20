"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  MENU_IMPORT_CONSENT_LABELS,
  MENU_IMPORT_PLATFORM_LABELS,
  WEEKDAY_LABELS_TR,
  draftItemCount,
  looksBlocked,
  parseMenuHtml,
  visibleText,
  type MenuImportConsentMethod,
  type MenuImportDraft,
  type MenuImportRecord,
  type MenuImportSource,
} from "@uff/shared";
import { api } from "@/lib/api";
import { formatDateTime, tl, today } from "@/lib/format";

interface EditItem {
  key: string;
  on: boolean;
  name: string;
  description: string;
  price: string;
  imageUrl: string | null;
}
interface EditCategory {
  key: string;
  on: boolean;
  name: string;
  items: EditItem[];
}

const METHOD_LABELS: Record<MenuImportDraft["method"], string> = {
  yemeksepeti: "Yemeksepeti sayfa verisi",
  schema: "Sayfadaki menü bilgisi (schema.org)",
  generic: "Genel okuma",
  ai: "Yapay zekâ ile metinden",
};

const priceText = (kurus: number) => (kurus / 100).toFixed(2).replace(".", ",");
const parsePrice = (s: string) => {
  const n = Number(s.replace(/\s|TL|₺/gi, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};

function toEdit(d: MenuImportDraft): EditCategory[] {
  return d.categories.map((c, ci) => ({
    key: `c${ci}`,
    on: true,
    name: c.name,
    items: c.items.map((i, ii) => ({
      key: `c${ci}i${ii}`,
      on: true,
      name: i.name,
      description: i.description ?? "",
      price: priceText(i.price),
      imageUrl: i.imageUrl,
    })),
  }));
}

const SOURCE_TABS: { key: MenuImportSource; label: string }[] = [
  { key: "url", label: "Sayfa linki" },
  { key: "html", label: "Kaydedilmiş sayfa (HTML)" },
  { key: "text", label: "Sayfa metni" },
];

/**
 * Restoranın Yemeksepeti / Uber Eats (Trendyol Go) sayfasındaki kendi
 * menüsünü, restoranın izniyle ÜFF menüsüne aktarır: önizleme, düzeltme,
 * izin kaydı ve onay.
 */
export function MenuImport() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const [restaurantName, setRestaurantName] = useState<string | null>(null);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [history, setHistory] = useState<MenuImportRecord[]>([]);

  const [source, setSource] = useState<MenuImportSource>("url");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState<MenuImportDraft | null>(null);
  const [cats, setCats] = useState<EditCategory[]>([]);
  const [useHours, setUseHours] = useState(false);
  const [useCover, setUseCover] = useState(false);
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [images, setImages] = useState(true);

  const [givenBy, setGivenBy] = useState("");
  const [consentMethod, setConsentMethod] = useState<MenuImportConsentMethod | "">("");
  const [givenAt, setGivenAt] = useState(today());
  const [note, setNote] = useState("");
  const [affirm, setAffirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<MenuImportRecord | null>(null);

  const loadStatus = useCallback(() => {
    if (!id) return;
    api.menuImportStatus(id).then(
      (s) => {
        setAiEnabled(s.aiEnabled);
        setHistory(s.history);
      },
      () => undefined,
    );
  }, [id]);

  useEffect(() => {
    if (!id) return;
    api.restaurant(id, "day", today()).then(
      (r) => setRestaurantName(r.restaurant.name),
      (e: Error) => setError(e.message),
    );
    loadStatus();
  }, [id, loadStatus]);

  // Fotoğraflar arka planda inerken geçmişi yenile
  const pending = history.some((h) => h.imageStatus === "pending");
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(loadStatus, 5000);
    return () => clearInterval(t);
  }, [pending, loadStatus]);

  if (!id) return <p className="error">Restoran seçilmedi.</p>;

  async function preview() {
    setLoading(true);
    setError(null);
    setSaved(null);
    try {
      let d: MenuImportDraft;
      if (source === "url") d = await api.menuImportUrl(id, url.trim());
      else if (source === "html") {
        if (!file) throw new Error("Kaydettiğiniz .html dosyasını seçin");
        // Sayfa tarayıcıda okunur: çok MB'lık dosya sunucuya gönderilmez.
        const html = await file.text();
        if (!/<html|<script|<body/i.test(html)) throw new Error("Bu dosya bir web sayfası (HTML) değil");
        if (looksBlocked(html))
          throw new Error(
            'Kaydedilen sayfa "erişim engellendi" sayfası. Sayfayı tarayıcıda normal açıp menü göründükten sonra kaydedin.',
          );
        const parsed = parseMenuHtml(html, null);
        if (draftItemCount(parsed)) d = parsed;
        else {
          // Yapı tanınmadı: yalnızca görünen metin yapay zekâya gider (sunucuda ANTHROPIC_API_KEY gerekir)
          const pageText = visibleText(html).slice(0, 400_000);
          if (pageText.length < 20)
            throw new Error(
              "Bu sayfada menü bulunamadı. Sayfanın menü kısmı tamamen yüklendikten sonra kaydettiğinizden emin olun.",
            );
          const ai = await api.menuImportText(id, pageText, null);
          d = { ...ai, coverImageUrl: parsed.coverImageUrl };
        }
      } else d = await api.menuImportText(id, text, url.trim() || null);
      setDraft(d);
      setCats(toEdit(d));
      setUseHours(!!d.openingHours);
      setUseCover(!!d.coverImageUrl);
    } catch (e) {
      setError((e as Error).message);
      setDraft(null);
    } finally {
      setLoading(false);
    }
  }

  const updateCat = (key: string, patch: Partial<EditCategory>) =>
    setCats((cs) => cs.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  const updateItem = (ck: string, ik: string, patch: Partial<EditItem>) =>
    setCats((cs) =>
      cs.map((c) => (c.key === ck ? { ...c, items: c.items.map((i) => (i.key === ik ? { ...i, ...patch } : i)) } : c)),
    );

  const chosen = cats
    .filter((c) => c.on)
    .map((c) => ({ ...c, items: c.items.filter((i) => i.on) }))
    .filter((c) => c.items.length);
  const itemCount = chosen.reduce((n, c) => n + c.items.length, 0);
  const badPrice = chosen.flatMap((c) => c.items).filter((i) => !parsePrice(i.price) || !i.name.trim()).length;
  const emptyCat = chosen.some((c) => !c.name.trim());
  const consentOk = givenBy.trim().length >= 3 && !!consentMethod && !!givenAt && affirm;
  const canSave = !!draft && itemCount > 0 && !badPrice && !emptyCat && consentOk && !saving;

  async function commit() {
    if (!draft || !consentMethod) return;
    setSaving(true);
    setError(null);
    try {
      const { record } = await api.menuImportCommit(id, {
        source,
        platform: draft.platform,
        sourceUrl: draft.sourceUrl ?? (url.trim() || null),
        mode,
        downloadImages: images,
        openingHours: useHours ? draft.openingHours : null,
        coverImageUrl: useCover ? draft.coverImageUrl : null,
        categories: chosen.map((c) => ({
          name: c.name.trim(),
          items: c.items.map((i) => ({
            name: i.name.trim(),
            description: i.description.trim() || null,
            price: parsePrice(i.price)!,
            imageUrl: i.imageUrl,
            variant: null,
          })),
        })),
        consent: { givenBy: givenBy.trim(), method: consentMethod, givenAt, note: note.trim() || null },
      });
      setSaved(record);
      setDraft(null);
      setCats([]);
      setAffirm(false);
      loadStatus();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const nameMismatch =
    draft?.restaurantName &&
    restaurantName &&
    !draft.restaurantName.toLocaleLowerCase("tr").includes(restaurantName.toLocaleLowerCase("tr").split(" ")[0] ?? "");

  return (
    <>
      <Link href={`/restoran?id=${encodeURIComponent(id)}`} className="back">
        ‹ {restaurantName ?? "Restoran"}
      </Link>
      <div className="page-head">
        <div>
          <h1>Menü içe aktar</h1>
          <p className="muted small">
            Restoranın Yemeksepeti ya da Uber Eats (Trendyol Go) sayfasındaki kendi menüsünü ÜFF’ye taşır. Önce önizleme
            gelir, siz düzeltip onaylayınca kaydedilir.
          </p>
        </div>
      </div>

      <section className="card import-note">
        <p className="small">
          ⚠️ Yalnızca izni alınmış restoranın kendi sayfası için, kurulumda bir kez kullanın. Restoranın izni olsa da
          platformların kullanım şartları otomatik veri çekmeyi yasaklayabilir; toplu ya da sık kullanmayın. Sunucu iki
          indirme arasında 15 saniye bekler.
        </p>
      </section>

      <section className="card">
        <h2>1. Kaynak</h2>
        <div className="tabs small-tabs">
          {SOURCE_TABS.map((t) => (
            <button key={t.key} className={source === t.key ? "active" : ""} onClick={() => setSource(t.key)}>
              {t.label}
            </button>
          ))}
        </div>

        {source === "url" ? (
          <div className="import-form">
            <label>
              Restoranın sayfa adresi
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.yemeksepeti.com/restaurant/…"
                inputMode="url"
              />
            </label>
            <p className="muted small">
              Sunucu sayfayı bir kez indirir. Site engellerse (sık olur) “Kaydedilmiş sayfa” sekmesini kullanın.
            </p>
          </div>
        ) : null}

        {source === "html" ? (
          <div className="import-form">
            <ol className="small steps">
              <li>Restoranın sayfasını kendi tarayıcınızda açın, menünün tamamı görünene kadar aşağı kaydırın.</li>
              <li>
                Ctrl+S (Mac: Cmd+S) ile kaydedin. Biçim olarak “Web sayfası, yalnızca HTML” ya da “Web sayfası, tamamı”
                seçebilirsiniz.
              </li>
              <li>Kaydedilen .html dosyasını aşağıdan seçin.</li>
            </ol>
            <input type="file" accept=".html,.htm,text/html" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
        ) : null}

        {source === "text" ? (
          <div className="import-form">
            <p className="muted small">
              Sayfayı tarayıcıda açın, menü göründükten sonra Ctrl+A ve Ctrl+C yapıp buraya yapıştırın. Menüyü yapay zekâ
              okur; fotoğraflar bu yolla gelmez.
              {aiEnabled ? null : <strong> Bu yol için sunucuya ANTHROPIC_API_KEY eklenmeli.</strong>}
            </p>
            <label>
              Sayfa adresi (isteğe bağlı, kayıt için)
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
            </label>
            <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Sayfa metni…" />
          </div>
        ) : null}

        <button
          className="primary"
          disabled={
            loading || (source === "url" ? !url.trim() : source === "html" ? !file : text.trim().length < 20)
          }
          onClick={preview}
        >
          {loading ? "Okunuyor…" : "Menüyü önizle"}
        </button>
        {error ? <p className="error">{error}</p> : null}
        {saved ? (
          <p className="notice ok">
            ✓ {saved.itemCount} ürün {saved.categoryCount} kategoride menüye eklendi
            {saved.skippedCount ? `, ${saved.skippedCount} ürün zaten vardı, atlandı` : ""}.
            {saved.imageStatus === "pending" ? " Fotoğraflar arka planda iniyor." : ""}
          </p>
        ) : null}
      </section>

      {draft ? (
        <section className="card">
          <h2>2. Önizleme ve düzeltme</h2>
          <p className="small muted">
            {MENU_IMPORT_PLATFORM_LABELS[draft.platform]} · {METHOD_LABELS[draft.method]}
            {draft.restaurantName ? ` · Sayfadaki ad: ${draft.restaurantName}` : ""}
          </p>
          {nameMismatch ? (
            <p className="notice">
              Sayfadaki restoran adı “{draft.restaurantName}”, ÜFF’deki “{restaurantName}”. Doğru restoranın sayfası
              olduğundan emin olun.
            </p>
          ) : null}
          {draft.warnings.map((w) => (
            <p key={w} className="notice">
              {w}
            </p>
          ))}

          {draft.coverImageUrl ? (
            <div className="import-cover">
              <label className="check">
                <input type="checkbox" checked={useCover} onChange={(e) => setUseCover(e.target.checked)} />
                Kapak fotoğrafını da restorana yaz (mevcut kapak fotoğrafının yerine geçer)
              </label>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={draft.coverImageUrl} alt="Kapak fotoğrafı" referrerPolicy="no-referrer" />
            </div>
          ) : null}

          {draft.openingHours ? (
            <div className="import-hours">
              <label className="check">
                <input type="checkbox" checked={useHours} onChange={(e) => setUseHours(e.target.checked)} />
                Çalışma saatlerini de restorana yaz
              </label>
              <ul className="hours small">
                {draft.openingHours.map((h, i) => (
                  <li key={i}>
                    <span>{WEEKDAY_LABELS_TR[i]}</span>
                    <span>{h ? `${h.open} – ${h.close}` : "Kapalı"}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {cats.map((c) => (
            <div key={c.key} className={`import-cat${c.on ? "" : " dim"}`}>
              <div className="import-cat-head">
                <input type="checkbox" checked={c.on} onChange={(e) => updateCat(c.key, { on: e.target.checked })} />
                <input
                  className="cat-name"
                  value={c.name}
                  maxLength={50}
                  onChange={(e) => updateCat(c.key, { name: e.target.value })}
                />
                <span className="muted small">{c.items.filter((i) => i.on).length} ürün</span>
              </div>
              {c.on ? (
                <div className="table-wrap">
                  <table className="import-items">
                    <tbody>
                      {c.items.map((i) => {
                        const p = parsePrice(i.price);
                        return (
                          <tr key={i.key} className={i.on ? "" : "dim"}>
                            <td>
                              <input
                                type="checkbox"
                                checked={i.on}
                                onChange={(e) => updateItem(c.key, i.key, { on: e.target.checked })}
                              />
                            </td>
                            <td className="thumb">
                              {i.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={i.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                              ) : null}
                            </td>
                            <td>
                              <input
                                value={i.name}
                                maxLength={80}
                                onChange={(e) => updateItem(c.key, i.key, { name: e.target.value })}
                              />
                              <input
                                className="desc"
                                value={i.description}
                                maxLength={300}
                                placeholder="Açıklama"
                                onChange={(e) => updateItem(c.key, i.key, { description: e.target.value })}
                              />
                            </td>
                            <td className="price">
                              <input
                                value={i.price}
                                inputMode="decimal"
                                className={i.on && !p ? "bad-input" : ""}
                                onChange={(e) => updateItem(c.key, i.key, { price: e.target.value })}
                              />
                              <span className="muted small">{p ? tl(p) : "Fiyat?"}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}

      {draft ? (
        <section className="card">
          <h2>3. Aktarım ve restoranın izni</h2>
          <div className="import-form">
            <label className="check">
              <input type="radio" checked={mode === "append"} onChange={() => setMode("append")} />
              Mevcut menüye ekle (aynı kategoride aynı adlı ürün varsa atlanır)
            </label>
            <label className="check">
              <input type="radio" checked={mode === "replace"} onChange={() => setMode("replace")} />
              Mevcut menüyü kaldırıp bununla değiştir (eski ürünler menüden kalkar, geçmiş siparişler korunur)
            </label>
            <label className="check">
              <input type="checkbox" checked={images} onChange={(e) => setImages(e.target.checked)} />
              Ürün fotoğraflarını da ÜFF’ye indir (arka planda, birkaç dakika sürebilir)
            </label>

            <h3>Restoranın izni</h3>
            <div className="consent-grid">
              <label>
                İzni veren kişi
                <input
                  value={givenBy}
                  maxLength={120}
                  onChange={(e) => setGivenBy(e.target.value)}
                  placeholder="Ad Soyad (işletme sahibi)"
                />
              </label>
              <label>
                İzin nasıl alındı
                <select
                  value={consentMethod}
                  onChange={(e) => setConsentMethod(e.target.value as MenuImportConsentMethod)}
                >
                  <option value="">Seçin</option>
                  {Object.entries(MENU_IMPORT_CONSENT_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                İzin tarihi
                <input type="date" value={givenAt} max={today()} onChange={(e) => setGivenAt(e.target.value)} />
              </label>
            </div>
            <label>
              Not (isteğe bağlı)
              <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="ör. WhatsApp mesajı 18.12" />
            </label>
            <label className="check">
              <input type="checkbox" checked={affirm} onChange={(e) => setAffirm(e.target.checked)} />
              Bu restoran, kendi menüsünün, fiyatlarının ve fotoğraflarının ÜFF’ye aktarılmasına izin verdi.
            </label>
          </div>
          {badPrice ? <p className="error">{badPrice} üründe ad ya da fiyat eksik/hatalı.</p> : null}
          {emptyCat ? <p className="error">Kategori adı boş olamaz.</p> : null}
          <button className="primary" disabled={!canSave} onClick={commit}>
            {saving ? "Kaydediliyor…" : `${itemCount} ürünü menüye aktar`}
          </button>
          {error ? <p className="error">{error}</p> : null}
        </section>
      ) : null}

      {history.length ? (
        <section className="card">
          <h2>Önceki aktarımlar</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Tarih</th>
                  <th>Kaynak</th>
                  <th>Ürün</th>
                  <th>Fotoğraf</th>
                  <th>İzin</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td>{formatDateTime(h.createdAt)}</td>
                    <td>
                      {MENU_IMPORT_PLATFORM_LABELS[h.platform]}
                      {h.mode === "replace" ? " · değiştirildi" : ""}
                      {h.sourceUrl ? (
                        <>
                          <br />
                          <a href={h.sourceUrl} target="_blank" rel="noreferrer" className="small">
                            sayfa
                          </a>
                        </>
                      ) : null}
                    </td>
                    <td>
                      {h.itemCount}
                      {h.skippedCount ? <span className="muted small"> (+{h.skippedCount} atlandı)</span> : null}
                    </td>
                    <td>
                      {h.imageStatus === "none"
                        ? "–"
                        : h.imageStatus === "pending"
                          ? `iniyor… ${h.imageCount}`
                          : `${h.imageCount}${h.imageFailed ? ` (${h.imageFailed} inmedi)` : ""}`}
                    </td>
                    <td className="small">
                      {h.consentBy}
                      <br />
                      <span className="muted">
                        {MENU_IMPORT_CONSENT_LABELS[h.consentMethod]} · {h.consentAt.split("-").reverse().join(".")}
                        {h.consentNote ? ` · ${h.consentNote}` : ""}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}
