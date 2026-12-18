"use client";

import { useCallback, useEffect, useState } from "react";
import { EARNINGS_LOCKED_MESSAGE, type CreatedIntegrationKey, type IntegrationKeyDto } from "@uff/shared";
import { API_URL, api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { usePanel } from "./PanelProvider";

/**
 * Sipariş birleştirici / adisyon / POS programları: restoran program için API
 * anahtarı oluşturur, webhook adresini girer ve müşteri telefonunun
 * paylaşılıp paylaşılmayacağına karar verir (KVKK).
 */
export function Integrations() {
  const { restaurant, owner } = usePanel();
  const [list, setList] = useState<IntegrationKeyDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedIntegrationKey | null>(null);
  const [form, setForm] = useState({ name: "", webhookUrl: "", sharePhone: false, kvkk: false });
  const [password, setPassword] = useState("");
  const [needPassword, setNeedPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    api
      .integrations()
      .then(setList)
      .catch((e: Error) => setError(e.message));
  }, []);
  // Restoran değişince liste yenilenir
  useEffect(load, [load, restaurant.id]);
  // Kazançlar şifresi açık değilse anahtar oluştururken şifre sorulur
  useEffect(() => {
    api.earningsAccess().then(
      (a) => setNeedPassword(!a.unlockedUntil),
      () => setNeedPassword(true),
    );
  }, [restaurant.id]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (form.sharePhone && !form.kvkk) {
      setStatus({ ok: false, text: "Telefon paylaşımı için KVKK onay kutusunu işaretleyin" });
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      // Anahtar kazanç verisine de eriştiği için panel şifresi istenir
      if (needPassword) {
        await api.unlockEarnings(password);
        setPassword("");
        setNeedPassword(false);
      }
      const key = await api.createIntegration({
        name: form.name,
        webhookUrl: form.webhookUrl || null,
        sharePhone: form.sharePhone,
      });
      setCreated(key);
      setForm({ name: "", webhookUrl: "", sharePhone: false, kvkk: false });
      void api.lockEarnings().catch(() => undefined);
      load();
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === EARNINGS_LOCKED_MESSAGE) {
        setNeedPassword(true);
        setStatus({ ok: false, text: "Güvenlik için panel şifrenizi girip tekrar deneyin" });
      } else setStatus({ ok: false, text: msg });
    } finally {
      setSaving(false);
    }
  };

  const update = async (k: IntegrationKeyDto, input: Partial<{ webhookUrl: string | null; sharePhone: boolean }>) => {
    try {
      const next = await api.updateIntegration(k.id, input);
      setList((l) => l?.map((x) => (x.id === k.id ? next : x)) ?? l);
    } catch (err) {
      window.alert((err as Error).message);
    }
  };

  const togglePhone = (k: IntegrationKeyDto) => {
    if (
      !k.sharePhone &&
      !window.confirm(
        `Müşteri telefonları "${k.name}" programıyla paylaşılacak. KVKK açısından bu paylaşımın sorumluluğu restoranınızdadır; programla veri işleme sözleşmeniz olmalı. Onaylıyor musunuz?`,
      )
    )
      return;
    void update(k, { sharePhone: !k.sharePhone });
  };

  const editWebhook = (k: IntegrationKeyDto) => {
    const url = window.prompt("Webhook adresi (boş bırakırsanız kaldırılır)", k.webhookUrl ?? "");
    if (url === null) return;
    void update(k, { webhookUrl: url.trim() || null });
  };

  const test = async (k: IntegrationKeyDto) => {
    try {
      const r = await api.testIntegration(k.id);
      window.alert(r.ok ? "Deneme bildirimi ulaştı ✅" : `Ulaşmadı: ${r.error ?? "bilinmeyen hata"}`);
      load();
    } catch (err) {
      window.alert((err as Error).message);
    }
  };

  const remove = async (k: IntegrationKeyDto) => {
    if (!window.confirm(`"${k.name}" bağlantısı silinsin mi? Program artık sipariş alamaz.`)) return;
    try {
      await api.deleteIntegration(k.id);
      setList((l) => l?.filter((x) => x.id !== k.id) ?? l);
    } catch (err) {
      window.alert((err as Error).message);
    }
  };

  const field = (name: "name" | "webhookUrl") => ({
    value: form[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [name]: e.target.value })),
  });

  return (
    <>
      <div className="page-head">
        <h1>Entegrasyonlar</h1>
        <p className="muted">
          Yemeksepeti, Getir ve Trendyol siparişlerini tek ekranda topladığınız program (sipariş birleştirici, adisyon
          ya da POS) ÜFF siparişlerini de alabilir. Program için bir anahtar oluşturun ve programın destek ekibine
          verin.
        </p>
      </div>
      {error ? <p className="error banner">{error}</p> : null}

      {created ? (
        <section className="card">
          <h2>🔑 &quot;{created.name}&quot; anahtarı hazır</h2>
          <p className="muted small">
            Bu bilgiler yalnızca şimdi gösterilir. Kopyalayıp programın destek ekibine iletin; kaybederseniz bağlantıyı
            silip yenisini oluşturun.
          </p>
          <CopyRow label="API adresi" value={`${API_URL}/api/integration/v1`} />
          <CopyRow label="API anahtarı" value={created.apiKey} />
          <CopyRow label="Webhook imza anahtarı" value={created.webhookSecret} />
          <div className="form-actions">
            <button className="secondary-btn" onClick={() => setCreated(null)}>
              Kaydettim, kapat
            </button>
          </div>
        </section>
      ) : null}

      <form className="card settings-form" onSubmit={create}>
        <h2>Yeni program bağla</h2>
        <label>
          Program adı
          <input {...field("name")} maxLength={60} placeholder="ör. API Merkezi, SepetTakip, Adisyo" required />
        </label>
        <label>
          Webhook adresi (isteğe bağlı, program verir)
          <input {...field("webhookUrl")} maxLength={500} placeholder="https://…" inputMode="url" />
        </label>
        <label className="check wide">
          <input
            type="checkbox"
            checked={form.sharePhone}
            onChange={(e) => setForm((f) => ({ ...f, sharePhone: e.target.checked, kvkk: false }))}
          />
          Müşteri telefon numarasını bu programla paylaş
        </label>
        {form.sharePhone ? (
          <label className="check wide">
            <input
              type="checkbox"
              checked={form.kvkk}
              onChange={(e) => setForm((f) => ({ ...f, kvkk: e.target.checked }))}
            />
            <span className="small">
              Telefon numaralarının bu programa aktarılmasının KVKK kapsamında restoranımın sorumluluğunda olduğunu,
              programla veri işleme sözleşmem bulunduğunu ve numaraları yalnızca sipariş teslimi için kullanacağımı
              onaylıyorum.
            </span>
          </label>
        ) : null}
        {needPassword ? (
          <label className="wide">
            Panel şifresi ({owner.email ?? owner.phone})
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
        ) : null}
        <p className="muted small wide">
          Program; yeni siparişleri, iptal/iadeleri ve kazanç bilgilerini görür, siparişi onaylayıp
          &quot;Yola çıktı&quot; / &quot;Teslim edildi&quot; yapabilir. Müşteri adı ve adresi her zaman, telefonu
          yalnızca izin verirseniz paylaşılır.
        </p>
        <div className="form-actions wide">
          {status ? <span className={status.ok ? "success" : "error"}>{status.text}</span> : null}
          <button className="primary" disabled={saving}>
            {saving ? "Oluşturuluyor…" : "Anahtar oluştur"}
          </button>
        </div>
      </form>

      {list === null ? (
        <p className="muted">Yükleniyor…</p>
      ) : list.length === 0 ? (
        <p className="muted">Henüz bağlı program yok.</p>
      ) : (
        list.map((k) => (
          <div key={k.id} className="card list-card">
            <div>
              <strong>🔌 {k.name}</strong>
              <span className={`pill ${k.lastUsedAt ? "green" : ""}`}>
                {k.lastUsedAt ? "Bağlandı" : "Henüz bağlanmadı"}
              </span>
              <div className="muted small">
                Anahtar: <code>{k.keyPreview}</code> · Oluşturma: {formatDateTime(k.createdAt)}
                {k.lastUsedAt ? ` · Son erişim: ${formatDateTime(k.lastUsedAt)}` : ""}
              </div>
              <div className="muted small">
                Webhook: {k.webhookUrl ?? "yok (program siparişleri kendisi sorgular)"}
                {k.lastWebhookError ? <span className="error"> · Son gönderim hatası: {k.lastWebhookError}</span> : null}
              </div>
              <div className="muted small">Müşteri telefonu: {k.sharePhone ? "paylaşılıyor" : "paylaşılmıyor"}</div>
            </div>
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <button className="secondary-btn" onClick={() => editWebhook(k)}>
                Webhook
              </button>
              {k.webhookUrl ? (
                <button className="secondary-btn" onClick={() => void test(k)}>
                  Dene
                </button>
              ) : null}
              <button className="secondary-btn" onClick={() => togglePhone(k)}>
                {k.sharePhone ? "Telefonu gizle" : "Telefonu paylaş"}
              </button>
              <button className="link danger" onClick={() => void remove(k)}>
                Sil
              </button>
            </div>
          </div>
        ))
      )}
    </>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0", flexWrap: "wrap" }}>
      <span className="small" style={{ minWidth: 160, fontWeight: 600 }}>
        {label}
      </span>
      <code style={{ wordBreak: "break-all", flex: 1 }}>{value}</code>
      <button
        type="button"
        className="secondary-btn"
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => setCopied(true));
        }}
      >
        {copied ? "Kopyalandı" : "Kopyala"}
      </button>
    </div>
  );
}
