"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  PASSWORD_MIN_LENGTH,
  type RestaurantAuthResponse,
  type RestaurantSessionDto,
  type RestaurantTerms,
} from "@uff/shared";
import { api } from "@/lib/api";
import { BRAND } from "@/lib/format";

type Mode = "login" | "signup" | "forgot";

/** Giriş yap / Kayıt ol. Başarılı olunca oturumu üst bileşene verir. */
export function AuthScreen({ onAuthed }: { onAuthed: (res: RestaurantAuthResponse) => void }) {
  const [mode, setMode] = useState<Mode>("login");

  return (
    <main className="container auth">
      <h1 className="auth-brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/uff-mark.svg" alt="" className="logo-mark" />
        {BRAND}
      </h1>
      <p className="muted">
        Restoran paneli: siparişlerini karşıla, menünü yönet, kazancını takip et.{" "}
        <Link href="/kayit">ÜFF&apos;e katılmayı düşünüyor musun? Tanıtım sayfası →</Link>
      </p>

      <div className="auth-tabs" role="tablist">
        <button role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>
          Giriş yap
        </button>
        <button role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "active" : ""} onClick={() => setMode("signup")}>
          Restoranını kaydet
        </button>
      </div>

      {mode === "login" ? (
        <LoginForm onAuthed={onAuthed} onSignup={() => setMode("signup")} onForgot={() => setMode("forgot")} />
      ) : mode === "forgot" ? (
        <ForgotForm onAuthed={onAuthed} onBack={() => setMode("login")} />
      ) : (
        <SignupForm onAuthed={onAuthed} onLogin={() => setMode("login")} />
      )}
    </main>
  );
}

function LoginForm({
  onAuthed,
  onSignup,
  onForgot,
}: {
  onAuthed: (r: RestaurantAuthResponse) => void;
  onSignup: () => void;
  onForgot: () => void;
}) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onAuthed(await api.login({ login, password }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="card auth-form" onSubmit={submit}>
      <label>
        E-posta ya da cep telefonu
        <input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoFocus required />
      </label>
      <label>
        Şifre
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
      </label>
      {error ? <p className="error">{error}</p> : null}
      <button className="primary" disabled={busy}>
        {busy ? "Giriş yapılıyor…" : "Giriş yap"}
      </button>
      <p className="muted small">
        <button type="button" className="link" onClick={onForgot}>
          Şifremi unuttum
        </button>
      </p>
      <p className="muted small">
        Hesabın yok mu?{" "}
        <button type="button" className="link" onClick={onSignup}>
          Restoranını kaydet
        </button>
      </p>
    </form>
  );
}

/** Şifremi unuttum: yetkili cep telefonuna (ya da ÜFF ekibinden) gelen kodla yeni şifre */
function ForgotForm({ onAuthed, onBack }: { onAuthed: (r: RestaurantAuthResponse) => void; onBack: () => void }) {
  const [login, setLogin] = useState("");
  const [step, setStep] = useState<"request" | "code">("request");
  const [info, setInfo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function request(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.forgotPassword(login.trim());
      setInfo(`${res.message} Kod ${res.expiresInMinutes} dakika geçerli.`);
      setStep("code");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function reset(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < PASSWORD_MIN_LENGTH) return setError(`Şifre en az ${PASSWORD_MIN_LENGTH} karakter olmalı`);
    setBusy(true);
    setError(null);
    try {
      await api.resetPassword(login.trim(), code.trim(), password);
      onAuthed(await api.login({ login: login.trim(), password }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return step === "request" ? (
    <form className="card auth-form" onSubmit={request}>
      <h2>Şifremi unuttum</h2>
      <p className="muted small">E-postanı ya da yetkili cep telefonunu yaz. Kayıtlı telefona 6 haneli kod göndereceğiz.</p>
      <label>
        E-posta ya da cep telefonu
        <input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoFocus required />
      </label>
      {error ? <p className="error">{error}</p> : null}
      <button className="primary" disabled={busy}>
        {busy ? "Gönderiliyor…" : "Kod gönder"}
      </button>
      <p className="muted small">
        <button type="button" className="link" onClick={onBack}>
          Girişe dön
        </button>
      </p>
    </form>
  ) : (
    <form className="card auth-form" onSubmit={reset}>
      <h2>Yeni şifre belirle</h2>
      {info ? <p className="success">{info}</p> : null}
      <label>
        6 haneli kod
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          required
        />
      </label>
      <label>
        Yeni şifre
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
      </label>
      {error ? <p className="error">{error}</p> : null}
      <button className="primary" disabled={busy}>
        {busy ? "Kaydediliyor…" : "Şifremi değiştir ve giriş yap"}
      </button>
      <p className="muted small">
        <button type="button" className="link" onClick={() => setStep("request")}>
          Kodu tekrar iste
        </button>
      </p>
    </form>
  );
}

const EMPTY = {
  ownerName: "",
  ownerPhone: "",
  email: "",
  password: "",
  password2: "",
  restaurantName: "",
  address: "",
  restaurantPhone: "",
  cuisines: "",
};

/**
 * Restoran kaydı. `onAdded` verilirse giriş yapmış hesaba yeni restoran ekler
 * (yetkili bilgileri ve şifre sorulmaz).
 */
export function SignupForm({
  onAuthed,
  onLogin,
  onAdded,
  onCancel,
}: {
  onAuthed?: (r: RestaurantAuthResponse) => void;
  onLogin?: () => void;
  onAdded?: (s: RestaurantSessionDto) => void;
  onCancel?: () => void;
}) {
  const adding = !!onAdded;
  const [form, setForm] = useState(EMPTY);
  const [terms, setTerms] = useState<RestaurantTerms | null>(null);
  const [termsError, setTermsError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.terms().then(setTerms, (e: Error) => setTermsError(e.message));
  }, []);

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!terms) return;
    if (!adding) {
      if (form.password.length < PASSWORD_MIN_LENGTH) return setError(`Şifre en az ${PASSWORD_MIN_LENGTH} karakter olmalı`);
      if (form.password !== form.password2) return setError("Şifreler aynı değil");
    }
    if (!accepted) return setError("Devam etmek için komisyon ve şartları kabul etmelisiniz");
    setBusy(true);
    setError(null);
    const restaurant = {
      restaurantName: form.restaurantName,
      address: form.address,
      restaurantPhone: form.restaurantPhone || null,
      cuisines: form.cuisines
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean),
      acceptTerms: accepted,
      termsVersion: terms.version,
    };
    try {
      if (onAdded) onAdded(await api.addRestaurant(restaurant));
      else
        onAuthed?.(
          await api.signup({
            ownerName: form.ownerName,
            ownerPhone: form.ownerPhone,
            email: form.email,
            password: form.password,
            ...restaurant,
          }),
        );
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const rate = terms ? `%${terms.commissionPercent.toLocaleString("tr-TR")}` : "…";

  return (
    <form className="auth-signup" onSubmit={submit}>
      {adding ? null : (
      <section className="card settings-form two">
        <h2>Yetkili bilgileri</h2>
        <p className="muted small wide">
          Birden fazla restoranın mı var? Her restoranı aynı e-posta, telefon ve şifreyle kaydedebilirsin; hepsi tek
          hesapta toplanır ve panelden restoranlar arasında geçiş yaparsın.
        </p>
        <label>
          Ad soyad
          <input {...field("ownerName")} autoComplete="name" required />
        </label>
        <label>
          Cep telefonu
          <input {...field("ownerPhone")} inputMode="tel" placeholder="0532 123 45 67" autoComplete="tel" required />
        </label>
        <label className="wide">
          E-posta
          <input {...field("email")} type="email" autoComplete="email" required />
        </label>
        <label>
          Şifre (en az {PASSWORD_MIN_LENGTH} karakter)
          <input {...field("password")} type="password" autoComplete="new-password" required />
        </label>
        <label>
          Şifre tekrar
          <input {...field("password2")} type="password" autoComplete="new-password" required />
        </label>
      </section>
      )}

      <section className="card settings-form two">
        <h2>Restoran bilgileri</h2>
        <label className="wide">
          Restoran adı
          <input {...field("restaurantName")} required />
        </label>
        <label className="wide">
          Açık adres
          <input {...field("address")} placeholder="Mahalle, cadde/sokak, no, ilçe / Isparta" required />
        </label>
        <label>
          Restoran telefonu (isteğe bağlı)
          <input {...field("restaurantPhone")} inputMode="tel" placeholder="0246 123 45 67" />
        </label>
        <label>
          Mutfak etiketleri (virgülle)
          <input {...field("cuisines")} placeholder="Kebap, Pide" />
        </label>
      </section>

      <section className="card terms">
        <div className="terms-head">
          <h2>Komisyon ve şartlar</h2>
          <div className="commission">
            <strong>{rate}</strong>
            <span className="muted small">sipariş başına komisyon</span>
          </div>
        </div>
        {termsError ? <p className="error">Şartlar yüklenemedi: {termsError}</p> : null}
        {terms ? (
          <div className="terms-body">
            <p className="terms-title">{terms.title}</p>
            {terms.sections.map((s) => (
              <div key={s.heading}>
                <strong>{s.heading}</strong>
                <p>{s.body}</p>
              </div>
            ))}
          </div>
        ) : !termsError ? (
          <p className="muted">Yükleniyor…</p>
        ) : null}
        <label className="check">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} disabled={!terms} />
          <span>
            {rate} komisyon oranını ve yukarıdaki şartları okudum, kabul ediyorum.
          </span>
        </label>
      </section>

      {error ? <p className="error banner">{error}</p> : null}
      <div className="form-actions">
        {adding ? (
          <button type="button" className="link" onClick={onCancel}>
            Vazgeç
          </button>
        ) : (
          <button type="button" className="link" onClick={onLogin}>
            Zaten hesabım var
          </button>
        )}
        <button className="primary" disabled={busy || !terms || !accepted}>
          {busy ? "Kaydediliyor…" : adding ? "Restoranı ekle" : "Kaydı tamamla"}
        </button>
      </div>
      <p className="muted small">
        Kayıt tamamlanınca restoranın ÜFF müşteri uygulamasında görünür. Menünü ekleyip hazır olduğunda panelden
        &quot;Siparişe aç&quot; ile sipariş almaya başlarsın.
      </p>
    </form>
  );
}
