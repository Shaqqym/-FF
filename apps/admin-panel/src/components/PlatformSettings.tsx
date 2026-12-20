"use client";

import { useEffect, useState } from "react";
import { PACKAGE_SIZE_INFO, PACKAGE_SIZES, type PackageSize, type PlatformSettingsDto } from "@uff/shared";
import { api } from "@/lib/api";
import { PlatformCampaigns } from "./PlatformCampaigns";

const toTL = (kurus: number) => String(kurus / 100).replace(".", ",");
const parseTL = (s: string) => {
  const n = Number(s.trim().replace(/\s|₺|TL/gi, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};

/** Platform ayarları: ücretsiz teslimat, ÜFF kampanyaları ve sürpriz paket fiyat sınırları. */
export function PlatformSettings() {
  const [settings, setSettings] = useState<PlatformSettingsDto | null>(null);
  const [prices, setPrices] = useState<Record<PackageSize, string>>({ SMALL: "", MEDIUM: "", LARGE: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  function apply(s: PlatformSettingsDto) {
    setSettings(s);
    setPrices({
      SMALL: toTL(s.packageMaxPrices.SMALL),
      MEDIUM: toTL(s.packageMaxPrices.MEDIUM),
      LARGE: toTL(s.packageMaxPrices.LARGE),
    });
  }

  useEffect(() => {
    api
      .settings()
      .then(apply)
      .catch((e: Error) => setMsg({ ok: false, text: e.message }));
  }, []);

  async function save(input: Parameters<typeof api.saveSettings>[0], okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      apply(await api.saveSettings(input));
      setMsg({ ok: true, text: okText });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function savePrices(e: React.FormEvent) {
    e.preventDefault();
    const parsed = {} as Record<PackageSize, number>;
    for (const size of PACKAGE_SIZES) {
      const v = parseTL(prices[size]);
      if (!v) return setMsg({ ok: false, text: `${PACKAGE_SIZE_INFO[size].label} için geçerli bir TL tutarı yazın` });
      parsed[size] = v;
    }
    void save({ packageMaxPrices: parsed }, "Fiyat sınırları kaydedildi. Yeni paketlerde hemen geçerli.");
  }

  if (!settings) return msg ? <div className="notice">{msg.text}</div> : <p className="muted">Yükleniyor…</p>;

  return (
    <>
      <div className="page-head">
        <h1>Ayarlar</h1>
      </div>
      {msg ? <div className={`notice${msg.ok ? " ok" : ""}`}>{msg.text}</div> : null}

      <section className="card">
        <h2>Ücretsiz teslimat kampanyası</h2>
        <p className="muted small">
          Açıkken tüm restoranlarda teslimat ücreti alınmaz ve müşteri uygulamasında &quot;Teslimat ücretsiz&quot;
          kampanyası olarak gösterilir. Kapatınca restoranların kendi teslimat ücretleri geri gelir.
        </p>
        <div className="manage-actions" style={{ marginTop: 10 }}>
          <strong>{settings.freeDelivery ? "Şu an AÇIK" : "Şu an KAPALI"}</strong>
          <button
            className={settings.freeDelivery ? "outline" : "primary"}
            disabled={busy}
            onClick={() =>
              void save(
                { freeDelivery: !settings.freeDelivery },
                settings.freeDelivery ? "Ücretsiz teslimat kapatıldı." : "Ücretsiz teslimat açıldı.",
              )
            }
          >
            {settings.freeDelivery ? "Kampanyayı kapat" : "Kampanyayı aç"}
          </button>
        </div>
      </section>

      <PlatformCampaigns />

      <form className="card" onSubmit={savePrices}>
        <h2>Sürpriz paket fiyat sınırları</h2>
        <p className="muted small">Restoranlar paketleri bu tutarların üzerinde satışa koyamaz.</p>
        <div className="pay-stats" style={{ marginTop: 10 }}>
          {PACKAGE_SIZES.map((size) => (
            <label key={size} className="small">
              {PACKAGE_SIZE_INFO[size].icon} {PACKAGE_SIZE_INFO[size].label} ({PACKAGE_SIZE_INFO[size].portions})
              <div className="toolbar" style={{ marginBottom: 0 }}>
                <input
                  inputMode="decimal"
                  value={prices[size]}
                  onChange={(e) => setPrices((p) => ({ ...p, [size]: e.target.value }))}
                />
                <span>TL</span>
              </div>
            </label>
          ))}
        </div>
        <button className="primary" disabled={busy}>
          Kaydet
        </button>
      </form>
    </>
  );
}
