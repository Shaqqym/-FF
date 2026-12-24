"use client";

import { useEffect, useRef, useState } from "react";
import {
  isPlatformCampaignLive,
  PLATFORM_CAMPAIGN_KIND_LABELS,
  platformCampaignLabel,
  type AdminPlatformCampaignDto,
  type CampaignType,
  type PlatformCampaignInput,
  type PlatformCampaignKind,
} from "@uff/shared";
import { api } from "@/lib/api";
import { formatDateTime, tl, today } from "@/lib/format";

interface Form {
  id: string | null;
  title: string;
  description: string;
  kind: PlatformCampaignKind;
  type: CampaignType;
  value: string;
  maxAmount: string;
  minOrderAmount: string;
  code: string;
  hidden: boolean;
  firstOrderOnly: boolean;
  perCustomerLimit: string;
  allRestaurants: boolean;
  restaurantIds: string[];
  startsAt: string;
  endsAt: string;
}

const EMPTY: Form = {
  id: null,
  title: "",
  description: "",
  kind: "DISCOUNT",
  type: "PERCENT",
  value: "",
  maxAmount: "",
  minOrderAmount: "",
  code: "",
  hidden: false,
  firstOrderOnly: false,
  perCustomerLimit: "1",
  allRestaurants: true,
  restaurantIds: [],
  startsAt: "",
  endsAt: "",
};

const num = (s: string) => {
  const n = Number(s.trim().replace(/\s|₺|TL|%/gi, "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};
const kurusOrNull = (s: string) => (s.trim() ? Math.round(num(s) * 100) : null);
const toTL = (k: number | null) => (k == null ? "" : String(k / 100).replace(".", ","));
/** ISO → datetime-local (tarayıcının saat dilimi) */
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromDto(c: AdminPlatformCampaignDto): Form {
  return {
    id: c.id,
    title: c.title,
    description: c.description ?? "",
    kind: c.kind,
    type: c.type,
    value: c.type === "PERCENT" ? String(c.value) : toTL(c.value),
    maxAmount: toTL(c.maxAmount),
    minOrderAmount: c.minOrderAmount ? toTL(c.minOrderAmount) : "",
    code: c.code ?? "",
    hidden: c.hidden,
    firstOrderOnly: c.firstOrderOnly,
    perCustomerLimit: c.perCustomerLimit == null ? "" : String(c.perCustomerLimit),
    allRestaurants: !c.restaurantIds.length,
    restaurantIds: c.restaurantIds,
    startsAt: toLocalInput(c.startsAt),
    endsAt: toLocalInput(c.endsAt),
  };
}

function status(c: AdminPlatformCampaignDto) {
  if (!c.active) return { text: "Durduruldu", cls: "s-rejected" };
  if (c.startsAt && new Date(c.startsAt).getTime() > Date.now()) return { text: "Başlayacak", cls: "" };
  if (!isPlatformCampaignLive(c)) return { text: "Süresi doldu", cls: "s-rejected" };
  return { text: "Yayında", cls: "s-delivered" };
}

/**
 * Ayarlar > ÜFF kampanyaları: sepet indirimi (% / TL) ya da teslimde ÜFFpara
 * iadesi; isteğe bağlı kupon kodu, ilk sipariş, kişi başı sınır, restoran ve
 * tarih seçimi. Maliyeti ÜFF karşılar, restoranın kazancı değişmez.
 */
export function PlatformCampaigns() {
  const [list, setList] = useState<AdminPlatformCampaignDto[] | null>(null);
  const [restaurants, setRestaurants] = useState<{ id: string; name: string }[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const top = useRef<HTMLElement>(null);

  useEffect(() => {
    api
      .platformCampaigns()
      .then(setList)
      .catch((e: Error) => setMsg({ ok: false, text: e.message }));
    api
      .overview("day", today())
      .then((o) => setRestaurants(o.restaurants.map((r) => ({ id: r.id, name: r.name }))))
      .catch(() => undefined);
  }, []);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  async function run(p: Promise<AdminPlatformCampaignDto[]>, okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      setList(await p);
      setMsg({ ok: true, text: okText });
      return true;
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const v = num(form.value);
    if (!form.title.trim()) return setMsg({ ok: false, text: "Kampanyaya bir ad verin" });
    if (!(v > 0)) return setMsg({ ok: false, text: "Geçerli bir indirim değeri yazın" });
    if (form.type === "PERCENT" && (v > 100 || !Number.isInteger(v)))
      return setMsg({ ok: false, text: "Yüzde 1 ile 100 arasında tam sayı olmalı" });
    if (!form.allRestaurants && !form.restaurantIds.length)
      return setMsg({ ok: false, text: "En az bir restoran seçin ya da Tüm restoranlar'ı işaretleyin" });
    const limit = form.perCustomerLimit.trim() ? num(form.perCustomerLimit) : null;
    if (limit != null && !(Number.isInteger(limit) && limit >= 1))
      return setMsg({ ok: false, text: "Kişi başı kullanım 1 veya daha büyük tam sayı olmalı (boş: sınırsız)" });
    const input: PlatformCampaignInput = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      kind: form.kind,
      type: form.type,
      value: form.type === "PERCENT" ? v : Math.round(v * 100),
      maxAmount: form.type === "PERCENT" ? kurusOrNull(form.maxAmount) : null,
      minOrderAmount: kurusOrNull(form.minOrderAmount) ?? 0,
      code: form.code.trim() || null,
      hidden: !!form.code.trim() && form.hidden,
      firstOrderOnly: form.firstOrderOnly,
      perCustomerLimit: limit,
      restaurantIds: form.allRestaurants ? [] : form.restaurantIds,
      startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
    };
    const ok = await run(
      form.id ? api.updatePlatformCampaign(form.id, input) : api.createPlatformCampaign(input),
      form.id ? "Kampanya güncellendi." : "Kampanya başlatıldı. Müşteri uygulamasında hemen görünür.",
    );
    if (ok) setForm(null);
  }

  function remove(c: AdminPlatformCampaignDto) {
    const used = c.usedCount > 0;
    if (
      !window.confirm(
        used
          ? `"${c.title}" kullanıldığı için raporlarda kalır; silinmez, durdurulur. Devam edilsin mi?`
          : `"${c.title}" silinsin mi?`,
      )
    )
      return;
    void run(api.deletePlatformCampaign(c.id), used ? "Kampanya durduruldu." : "Kampanya silindi.");
  }

  const nameOf = (id: string) => restaurants.find((r) => r.id === id)?.name ?? "Restoran";

  return (
    <>
      <section className="card" ref={top}>
        <div className="manage-actions" style={{ justifyContent: "space-between" }}>
          <div>
            <h2 style={{ marginBottom: 4 }}>ÜFF kampanyaları</h2>
            <p className="muted small">
              Sepet indirimi ya da teslimde ÜFFpara iadesi. Maliyeti ÜFF karşılar: restoranın kazancı ve komisyonu
              değişmez (indirim tutarı restorana ÜFFpara ile ödemedeki gibi ödenir). Restoranın kendi kampanyasıyla
              birlikte kullanılabilir; bir siparişte en fazla bir ÜFF kampanyası uygulanır.
            </p>
          </div>
          {!form ? (
            <button className="primary" onClick={() => (setMsg(null), setForm({ ...EMPTY }))}>
              + Yeni kampanya
            </button>
          ) : null}
        </div>
        {msg ? (
          <div className={`notice${msg.ok ? " ok" : ""}`} style={{ marginTop: 12 }}>
            {msg.text}
          </div>
        ) : null}

        {form ? (
          <form className="import-form" onSubmit={submit}>
            <h3 style={{ margin: 0 }}>{form.id ? "Kampanyayı düzenle" : "Yeni kampanya"}</h3>
            <label>
              Kampanya adı (müşteri görür)
              <input
                value={form.title}
                maxLength={60}
                placeholder="Ör. İlk siparişe %20 indirim"
                onChange={(e) => set("title", e.target.value)}
              />
            </label>
            <label>
              Açıklama (isteğe bağlı)
              <input
                value={form.description}
                maxLength={300}
                onChange={(e) => set("description", e.target.value)}
              />
            </label>
            <div>
              <div className="small strong" style={{ marginBottom: 4 }}>
                Kampanya türü
              </div>
              <div className="seg">
                {(["DISCOUNT", "CASHBACK"] as const).map((k) => (
                  <button
                    type="button"
                    key={k}
                    className={form.kind === k ? "active" : ""}
                    onClick={() => set("kind", k)}
                  >
                    {k === "DISCOUNT" ? "🏷️ " : "⭐ "}
                    {PLATFORM_CAMPAIGN_KIND_LABELS[k]}
                  </button>
                ))}
              </div>
              <p className="muted small" style={{ marginTop: 4 }}>
                {form.kind === "DISCOUNT"
                  ? "Müşteri sepette daha az öder."
                  : "Müşteri tam öder; sipariş teslim edilince ÜFFpara puanlarına eklenir (1 ÜFFpara = 1 TL indirim)."}
              </p>
            </div>
            <div className="consent-grid">
              <label>
                Hesap
                <select value={form.type} onChange={(e) => set("type", e.target.value as CampaignType)}>
                  <option value="PERCENT">Yüzde (%)</option>
                  <option value="AMOUNT">{form.kind === "CASHBACK" ? "Sabit ÜFFpara" : "Sabit tutar (TL)"}</option>
                </select>
              </label>
              <label>
                {form.type === "PERCENT" ? "Yüzde" : form.kind === "CASHBACK" ? "ÜFFpara" : "TL"}
                <input inputMode="decimal" value={form.value} onChange={(e) => set("value", e.target.value)} />
              </label>
              {form.type === "PERCENT" ? (
                <label>
                  En fazla (TL, boş: sınırsız)
                  <input
                    inputMode="decimal"
                    value={form.maxAmount}
                    onChange={(e) => set("maxAmount", e.target.value)}
                  />
                </label>
              ) : (
                <span />
              )}
            </div>
            <div className="consent-grid">
              <label>
                En az sepet tutarı (TL)
                <input
                  inputMode="decimal"
                  value={form.minOrderAmount}
                  placeholder="0"
                  onChange={(e) => set("minOrderAmount", e.target.value)}
                />
              </label>
              <label>
                Kupon kodu (isteğe bağlı)
                <input
                  value={form.code}
                  maxLength={20}
                  placeholder="Ör. HOSGELDIN"
                  onChange={(e) => set("code", e.target.value.toUpperCase())}
                />
              </label>
              <label>
                Kişi başı kullanım (boş: sınırsız)
                <input
                  inputMode="numeric"
                  value={form.perCustomerLimit}
                  onChange={(e) => set("perCustomerLimit", e.target.value)}
                />
              </label>
            </div>
            <p className="muted small" style={{ marginTop: -4 }}>
              Kodsuz kampanya uygun sepetlerde kendiliğinden uygulanır. Kupon kodu yazarsanız müşteri kuponu restoran
              kapaklarında ve sepette kodu ile görür; dokununca ya da kodu yazınca uygulanır.
            </p>
            {form.code.trim() ? (
              <label className="check">
                <input type="checkbox" checked={form.hidden} onChange={(e) => set("hidden", e.target.checked)} />
                <span>Gizli kupon: hiçbir yerde gösterme, yalnızca kodu bilen kullansın (ör. Instagram, broşür)</span>
              </label>
            ) : null}
            <label className="check">
              <input
                type="checkbox"
                checked={form.firstOrderOnly}
                onChange={(e) => set("firstOrderOnly", e.target.checked)}
              />
              <span>Yalnızca ilk siparişte (daha önce siparişi olmayan müşteriler)</span>
            </label>
            <div className="consent-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <label>
                Başlangıç (boş: hemen)
                <input
                  type="datetime-local"
                  value={form.startsAt}
                  onChange={(e) => set("startsAt", e.target.value)}
                />
              </label>
              <label>
                Bitiş (boş: süresiz)
                <input type="datetime-local" value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
              </label>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={form.allRestaurants}
                onChange={(e) => set("allRestaurants", e.target.checked)}
              />
              <span>Tüm restoranlarda geçerli</span>
            </label>
            {!form.allRestaurants ? (
              <div className="card" style={{ maxHeight: 220, overflowY: "auto", marginBottom: 0 }}>
                {restaurants.length ? (
                  restaurants.map((r) => (
                    <label key={r.id} className="check" style={{ fontWeight: 400 }}>
                      <input
                        type="checkbox"
                        checked={form.restaurantIds.includes(r.id)}
                        onChange={(e) =>
                          set(
                            "restaurantIds",
                            e.target.checked
                              ? [...form.restaurantIds, r.id]
                              : form.restaurantIds.filter((x) => x !== r.id),
                          )
                        }
                      />
                      <span>{r.name}</span>
                    </label>
                  ))
                ) : (
                  <p className="muted small">Restoran listesi yükleniyor…</p>
                )}
              </div>
            ) : null}
            <div className="manage-actions">
              <button className="primary" disabled={busy}>
                {form.id ? "Kaydet" : "Kampanyayı başlat"}
              </button>
              <button type="button" className="outline" disabled={busy} onClick={() => setForm(null)}>
                Vazgeç
              </button>
            </div>
          </form>
        ) : null}
      </section>

      <section className="table-wrap card">
        {!list ? (
          <p className="muted center">Yükleniyor…</p>
        ) : !list.length ? (
          <p className="muted center">Henüz ÜFF kampanyası yok. &quot;Yeni kampanya&quot; ile başlatın.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Kampanya</th>
                <th>Koşul</th>
                <th>Restoran</th>
                <th>Tarih</th>
                <th>Durum</th>
                <th className="num">Kullanım</th>
                <th className="num">ÜFF maliyeti</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((c) => {
                const s = status(c);
                return (
                  <tr key={c.id}>
                    <td>
                      <div className="strong">{c.title}</div>
                      <div className="muted small">
                        {PLATFORM_CAMPAIGN_KIND_LABELS[c.kind]}
                        {c.code ? ` · kod: ${c.code}${c.hidden ? " (gizli)" : ""}` : ""}
                      </div>
                    </td>
                    <td style={{ whiteSpace: "normal", minWidth: 200 }}>
                      {platformCampaignLabel(c, tl)}
                      <div className="muted small">
                        {c.perCustomerLimit == null ? "Kişi başı sınırsız" : `Kişi başı ${c.perCustomerLimit} kez`}
                      </div>
                    </td>
                    <td style={{ whiteSpace: "normal", minWidth: 140 }}>
                      {c.restaurantIds.length
                        ? c.restaurantIds.length > 2
                          ? `${c.restaurantIds.length} restoran`
                          : c.restaurantIds.map(nameOf).join(", ")
                        : "Tümü"}
                    </td>
                    <td className="small">
                      {c.startsAt ? formatDateTime(c.startsAt) : "Hemen"}
                      <br />
                      {c.endsAt ? `→ ${formatDateTime(c.endsAt)}` : "→ süresiz"}
                    </td>
                    <td>
                      <span className={`status ${s.cls}`}>{s.text}</span>
                    </td>
                    <td className="num">{c.usedCount}</td>
                    <td className="num">
                      {c.kind === "CASHBACK" ? `${c.totalCashbackPoints} ÜFFpara` : tl(c.totalDiscount)}
                    </td>
                    <td>
                      <div className="manage-actions" style={{ flexWrap: "nowrap", gap: 6 }}>
                        <button
                          className="outline"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              api.setPlatformCampaignActive(c.id, !c.active),
                              c.active ? "Kampanya durduruldu." : "Kampanya yeniden başlatıldı.",
                            )
                          }
                        >
                          {c.active ? "Durdur" : "Başlat"}
                        </button>
                        <button
                          className="outline"
                          disabled={busy}
                          onClick={() => (setMsg(null), setForm(fromDto(c)), top.current?.scrollIntoView({ behavior: "smooth" }))}
                        >
                          Düzenle
                        </button>
                        <button className="danger soft" disabled={busy} onClick={() => remove(c)}>
                          Sil
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
