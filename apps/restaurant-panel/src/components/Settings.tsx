"use client";

import { useState } from "react";
import { PASSWORD_MIN_LENGTH, type RestaurantSettingsInput } from "@uff/shared";
import { api } from "@/lib/api";
import { kurusToInput, parseTL } from "@/lib/format";
import { usePanel } from "./PanelProvider";
import { PhotoPicker } from "./PhotoPicker";
import { BlockedCustomersCard, CouriersCard, DeliveryAreasCard, OpeningHoursCard } from "./ServiceSettings";

/** Restoran ayarları: bilgiler, teslimat koşulları, açık/kapalı. */
export function Settings() {
  const { restaurant, setRestaurant, owner, commissionPercent, logout } = usePanel();
  const [form, setForm] = useState(() => ({
    name: restaurant.name,
    description: restaurant.description ?? "",
    address: restaurant.address,
    phone: restaurant.phone ?? "",
    cuisines: restaurant.cuisines.join(", "),
    etaMinutes: String(restaurant.etaMinutes),
    prepMinutes: String(restaurant.prepMinutes),
    minOrderAmount: kurusToInput(restaurant.minOrderAmount),
    // Ücretsiz teslimat kampanyasında müşteriye 0 gösterilir; restoranın kendi ücreti originalDeliveryFee
    deliveryFee: kurusToInput(restaurant.originalDeliveryFee ?? restaurant.deliveryFee),
  }));
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const minOrderAmount = parseTL(form.minOrderAmount || "0");
    const deliveryFee = parseTL(form.deliveryFee || "0");
    const etaMinutes = Number(form.etaMinutes);
    if (minOrderAmount === null) return setStatus({ ok: false, text: "Minimum sipariş tutarını TL olarak yazın, ör. 150" });
    if (deliveryFee === null) return setStatus({ ok: false, text: "Teslimat ücretini TL olarak yazın, ör. 20 (ücretsizse 0)" });
    const prepMinutes = Number(form.prepMinutes);
    if (!Number.isInteger(etaMinutes)) return setStatus({ ok: false, text: "Teslimat süresini dakika olarak yazın, ör. 35" });
    if (!Number.isInteger(prepMinutes)) return setStatus({ ok: false, text: "Hazırlanma süresini dakika olarak yazın, ör. 15" });
    if (prepMinutes >= etaMinutes)
      return setStatus({ ok: false, text: "Hazırlanma süresi toplam teslimat süresinden kısa olmalı" });

    const input: RestaurantSettingsInput = {
      name: form.name,
      description: form.description || null,
      address: form.address,
      phone: form.phone || null,
      cuisines: form.cuisines
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean),
      etaMinutes,
      prepMinutes,
      minOrderAmount,
      deliveryFee,
    };
    setSaving(true);
    try {
      setRestaurant(await api.updateSettings(restaurant.id, input));
      setStatus({ ok: true, text: "Kaydedildi" });
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function toggleOpen() {
    try {
      setRestaurant(await api.updateSettings(restaurant.id, { isOpen: !restaurant.isOpen }));
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Ayarlar</h1>
        <p className="muted">Müşteri uygulamasında ve fişte görünen bilgiler.</p>
      </div>

      <section className="card open-card">
        <div>
          <h2>Sipariş alımı</h2>
          <p className="muted">
            {restaurant.isOpen ? "Restoran şu an açık, sipariş alıyor." : "Restoran kapalı, müşteriler sipariş veremez."}
            {restaurant.autoOpenClose ? " Çalışma saatlerine göre otomatik açılıp kapanıyor." : ""}
          </p>
        </div>
        <button className={`toggle ${restaurant.isOpen ? "open" : "closed"}`} onClick={toggleOpen}>
          {restaurant.isOpen ? "Açık · Kapat" : "Kapalı · Aç"}
        </button>
      </section>

      <section className="card">
        <h2>Kapak fotoğrafı</h2>
        <p className="muted" style={{ marginBottom: 12 }}>
          Müşteri uygulamasında restoran listesinde ve menünün üstünde görünür. Yatay, aydınlık bir yemek ya da
          dükkân fotoğrafı en iyisi.
        </p>
        <PhotoPicker
          variant="cover"
          url={restaurant.imageUrl}
          alt={restaurant.name}
          onUpload={async (blob) => setRestaurant(await api.uploadRestaurantImage(restaurant.id, blob))}
          onRemove={async () => setRestaurant(await api.removeRestaurantImage(restaurant.id))}
        />
      </section>

      <form className="card settings-form" onSubmit={save}>
        <h2>Restoran bilgileri</h2>
        <label>
          Restoran adı
          <input {...field("name")} />
        </label>
        <label>
          Telefon (müşteri &quot;Restoranı ara&quot; ile bunu arar)
          <input {...field("phone")} inputMode="tel" placeholder="0246 123 45 67" />
          {!restaurant.phone ? (
            <span className="error small">Boşsa müşteri hesaptaki cep telefonunu arar.</span>
          ) : null}
        </label>
        <label className="wide">
          Adres
          <input {...field("address")} />
        </label>
        <label className="wide">
          Kısa açıklama
          <textarea {...field("description")} rows={2} placeholder="ör. 1985'ten beri odun ateşinde kebap" />
        </label>
        <label className="wide">
          Mutfak etiketleri (virgülle ayırın)
          <input {...field("cuisines")} placeholder="Kebap, Pide, Lahmacun" />
        </label>

        <h2 className="wide">Teslimat</h2>
        <label>
          Tahmini hazırlanma süresi (dakika)
          <input {...field("prepMinutes")} inputMode="numeric" />
        </label>
        <label>
          Toplam teslimat süresi (dakika)
          <input {...field("etaMinutes")} inputMode="numeric" />
        </label>
        <p className="muted small wide">
          Müşteri, siparişi onayladığınız andan itibaren bu sürelere göre geri sayım görür. Yoğun moddayken
          (sol menüde &quot;Yoğuna al&quot;) seçtiğiniz dakika iki süreye de eklenir.
        </p>
        <label>
          Minimum sipariş tutarı (TL)
          <input {...field("minOrderAmount")} inputMode="decimal" />
        </label>
        <label>
          Teslimat ücreti (TL)
          <input {...field("deliveryFee")} inputMode="decimal" />
        </label>
        {restaurant.originalDeliveryFee !== undefined ? (
          <p className="muted small wide">
            🛵 Şu an ÜFF&apos;nin &quot;Teslimat ücretsiz&quot; kampanyası açık: müşteriden teslimat ücreti alınmıyor,
            siparişlerde teslimat 0 TL görünür. Kampanya bitince buraya yazdığınız ücret geçerli olur.
          </p>
        ) : null}

        <div className="form-actions wide">
          {status ? <span className={status.ok ? "success" : "error"}>{status.text}</span> : null}
          <button className="primary" disabled={saving}>
            {saving ? "Kaydediliyor…" : "Kaydet"}
          </button>
        </div>
      </form>

      <OpeningHoursCard />
      <DeliveryAreasCard />
      <CouriersCard />
      <BlockedCustomersCard />

      <section className="card">
        <h2>Hesap</h2>
        <p className="muted">
          {owner.name ?? "Yetkili"} · {owner.email ?? owner.phone}
          {commissionPercent !== null ? ` · Komisyon oranı %${commissionPercent.toLocaleString("tr-TR")}` : ""}
        </p>
        <button className="link" onClick={logout}>
          Çıkış yap
        </button>
      </section>

      <PasswordCard />
    </>
  );
}

/** Şifre değiştirme: mevcut şifre + yeni şifre (iki kez) */
function PasswordCard() {
  const { restaurants } = usePanel();
  const empty = { current: "", next: "", next2: "" };
  const [form, setForm] = useState(empty);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (form.next.length < PASSWORD_MIN_LENGTH)
      return setStatus({ ok: false, text: `Yeni şifre en az ${PASSWORD_MIN_LENGTH} karakter olmalı` });
    if (form.next !== form.next2) return setStatus({ ok: false, text: "Yeni şifreler aynı değil" });
    if (form.next === form.current) return setStatus({ ok: false, text: "Yeni şifre mevcut şifreyle aynı olamaz" });
    setSaving(true);
    setStatus(null);
    try {
      await api.changePassword({ currentPassword: form.current, newPassword: form.next });
      setForm(empty);
      setStatus({
        ok: true,
        text: "Şifren değiştirildi. Bundan sonra yeni şifrenle giriş yap; diğer cihazlardaki oturumlar kapatıldı.",
      });
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="card settings-form two" onSubmit={submit}>
      <h2>Şifre değiştir</h2>
      <p className="muted small wide">
        {restaurants.length > 1
          ? `Şifre hesabın tüm restoranları (${restaurants.length}) için ortaktır.`
          : "Panele girişte kullandığın şifre."}
      </p>
      <label className="wide">
        Mevcut şifre
        <input {...field("current")} type="password" autoComplete="current-password" required />
      </label>
      <label>
        Yeni şifre (en az {PASSWORD_MIN_LENGTH} karakter)
        <input {...field("next")} type="password" autoComplete="new-password" required />
      </label>
      <label>
        Yeni şifre tekrar
        <input {...field("next2")} type="password" autoComplete="new-password" required />
      </label>
      {status ? <p className={`wide ${status.ok ? "success" : "error"}`}>{status.text}</p> : null}
      <div className="form-actions wide">
        <button className="primary" disabled={saving}>
          {saving ? "Kaydediliyor…" : "Şifreyi değiştir"}
        </button>
      </div>
    </form>
  );
}
