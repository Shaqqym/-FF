"use client";

import { useCallback, useEffect, useState } from "react";
import { campaignLabel, formatTRY, isCampaignLive, type CampaignDto, type CampaignType } from "@uff/shared";
import { api } from "@/lib/api";
import { formatDateTime, parseTL } from "@/lib/format";
import { usePanel } from "./PanelProvider";

const emptyForm = { title: "", description: "", type: "PERCENT" as CampaignType, value: "", minOrderAmount: "", endsAt: "" };

/** Restoran kampanyaları: sepet tutarına göre yüzde ya da TL indirim. */
export function Campaigns() {
  const { restaurant } = usePanel();
  const [list, setList] = useState<CampaignDto[] | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    api
      .campaigns(restaurant.id)
      .then(setList)
      .catch((e: Error) => setStatus({ ok: false, text: e.message }));
  }, [restaurant.id]);
  useEffect(load, [load]);

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const value = form.type === "PERCENT" ? Number(form.value) : parseTL(form.value);
    const minOrderAmount = parseTL(form.minOrderAmount || "0");
    if (form.title.trim().length < 2) return setStatus({ ok: false, text: "Kampanyaya bir ad verin, ör. Hafta sonu %15" });
    if (!value || !Number.isInteger(value) || value <= 0)
      return setStatus({
        ok: false,
        text: form.type === "PERCENT" ? "İndirim yüzdesini yazın, ör. 15" : "İndirim tutarını TL olarak yazın, ör. 50",
      });
    if (minOrderAmount === null) return setStatus({ ok: false, text: "Minimum sepeti TL olarak yazın (yoksa boş bırakın)" });
    setSaving(true);
    try {
      const created = await api.createCampaign(restaurant.id, {
        title: form.title.trim(),
        description: form.description.trim() || null,
        type: form.type,
        value,
        minOrderAmount,
        endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
      });
      setList((l) => [created, ...(l ?? [])]);
      setForm(emptyForm);
      setStatus({ ok: true, text: "Kampanya yayında. Müşteri sepetinde koşul sağlanınca indirim kendiliğinden düşer." });
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function toggle(c: CampaignDto) {
    try {
      const updated = await api.updateCampaign(c.id, { active: !c.active });
      setList((l) => (l ?? []).map((x) => (x.id === c.id ? updated : x)));
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    }
  }

  async function remove(c: CampaignDto) {
    if (!window.confirm(`"${c.title}" kampanyası silinsin mi?`)) return;
    try {
      await api.deleteCampaign(c.id);
      setList((l) => (l ?? []).filter((x) => x.id !== c.id));
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Kampanyalar</h1>
        <p className="muted">
          Müşteri uygulamasında &quot;Fırsatlar&quot; bölümünde ve restoran sayfanızda görünür. Birden fazla kampanya
          varsa müşteriye en çok indirim sağlayan uygulanır. İndirim sizin tarafınızdan karşılanır.
        </p>
      </div>

      <form className="card settings-form" onSubmit={create}>
        <h2>Yeni kampanya</h2>
        <label>
          Kampanya adı
          <input {...field("title")} maxLength={60} placeholder="ör. Hafta sonu %15" />
        </label>
        <label>
          İndirim türü
          <select {...field("type")}>
            <option value="PERCENT">Yüzde (%)</option>
            <option value="AMOUNT">Tutar (TL)</option>
          </select>
        </label>
        <label>
          {form.type === "PERCENT" ? "İndirim yüzdesi" : "İndirim tutarı (TL)"}
          <input {...field("value")} inputMode="decimal" placeholder={form.type === "PERCENT" ? "ör. 15" : "ör. 50"} />
        </label>
        <label>
          Minimum sepet (TL, isteğe bağlı)
          <input {...field("minOrderAmount")} inputMode="decimal" placeholder="ör. 300" />
        </label>
        <label>
          Bitiş (isteğe bağlı)
          <input {...field("endsAt")} type="datetime-local" />
        </label>
        <label>
          Kısa açıklama (isteğe bağlı)
          <input {...field("description")} maxLength={200} />
        </label>
        <div className="form-actions wide">
          {status ? <span className={status.ok ? "success" : "error"}>{status.text}</span> : null}
          <button className="primary" disabled={saving}>
            {saving ? "Kaydediliyor…" : "Kampanyayı başlat"}
          </button>
        </div>
      </form>

      {list === null ? (
        <p className="muted">Yükleniyor…</p>
      ) : list.length === 0 ? (
        <p className="muted">Henüz kampanya yok.</p>
      ) : (
        list.map((c) => {
          const live = isCampaignLive(c);
          return (
            <div key={c.id} className={`card list-card ${live ? "" : "off"}`}>
              <div>
                <strong>🏷️ {c.title}</strong>
                <span className={`pill ${live ? "green" : ""}`}>
                  {live ? "Yayında" : c.active ? "Süresi doldu" : "Durduruldu"}
                </span>
                <div>{campaignLabel(c, formatTRY)}</div>
                <div className="muted small">
                  {c.description ? `${c.description} · ` : ""}
                  {c.endsAt ? `Bitiş: ${formatDateTime(c.endsAt)}` : "Süresiz"}
                </div>
              </div>
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <button className="secondary-btn" onClick={() => void toggle(c)}>
                  {c.active ? "Durdur" : "Yeniden başlat"}
                </button>
                <button className="link danger" onClick={() => void remove(c)}>
                  Sil
                </button>
              </div>
            </div>
          );
        })
      )}
    </>
  );
}
