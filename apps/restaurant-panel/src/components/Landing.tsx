"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { RestaurantTerms } from "@uff/shared";
import { api, session } from "@/lib/api";
import { BRAND } from "@/lib/format";
import { SignupForm } from "./AuthScreen";

const FEATURES = [
  { icon: "🔔", title: "Canlı sipariş ekranı", text: "Yeni sipariş sesli bildirimle düşer, tek tıkla onayla, fişini yazdır." },
  { icon: "🛵", title: "Kendi kuryen", text: "Teslimatı kendi kuryen yapar; müşteri kuryeyi uygulamadan arayabilir." },
  { icon: "📍", title: "Bölgeni sen seç", text: "Hangi mahallelere teslimat yapacağını ve çalışma saatlerini belirle." },
  { icon: "⏰", title: "Otomatik aç / kapa", text: "Çalışma saatinde kendiliğinden açılır, kapanış saatinde kapanır." },
  { icon: "📈", title: "Kazanç raporları", text: "Günlük, haftalık, aylık kazancını ve ödeme yöntemlerini gör." },
  { icon: "🏷️", title: "Kampanya ve yorumlar", text: "Kampanya aç, sürpriz paket sat, müşteri yorumlarına cevap yaz." },
];

const STEPS = [
  "Formu doldur, şartları onayla.",
  "Panele girip menünü ve fotoğraflarını ekle.",
  "Teslimat bölgelerini ve çalışma saatlerini seç.",
  "\"Siparişe aç\" de, siparişler gelmeye başlasın.",
];

/** Restoranların web'den üye olduğu tanıtım ve kayıt sayfası (/kayit). */
export function Landing() {
  const [terms, setTerms] = useState<RestaurantTerms | null>(null);
  const router = useRouter();
  const loggedIn = useSyncExternalStore(
    () => () => undefined,
    () => !!session.get(),
    () => false,
  );

  useEffect(() => {
    api.terms().then(setTerms, () => undefined);
  }, []);

  const rate = terms ? `%${terms.commissionPercent.toLocaleString("tr-TR")}` : null;

  return (
    <div className="landing">
      <header className="landing-nav">
        <Link href="/kayit" className="landing-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/uff-mark.svg" alt="" className="logo-mark" />
          {BRAND}
        </Link>
        <Link href="/" className="landing-login">
          {loggedIn ? "Panele git →" : "Giriş yap"}
        </Link>
      </header>

      <section className="landing-hero">
        <div>
          <h1>Restoranını ÜFF&apos;e ekle, siparişler kapına gelsin</h1>
          <p>
            Isparta&apos;nın yemek sipariş uygulaması ÜFF&apos;te yerini al. Kayıt ücretsiz, birkaç dakika sürer;
            biter bitmez restoran paneline yönlendirilirsin.
          </p>
          <div className="landing-cta">
            <a href="#kayit-formu" className="primary">
              Hemen ücretsiz kaydol
            </a>
            {rate ? (
              <span className="landing-rate">
                Sadece <strong>{rate}</strong> sipariş başı komisyon · aylık ücret yok
              </span>
            ) : null}
          </div>
        </div>
      </section>

      <section className="landing-features">
        {FEATURES.map((f) => (
          <div key={f.title} className="card">
            <span className="landing-icon" aria-hidden>
              {f.icon}
            </span>
            <h2>{f.title}</h2>
            <p className="muted">{f.text}</p>
          </div>
        ))}
      </section>

      <section className="landing-steps card">
        <h2>Nasıl çalışır?</h2>
        <ol>
          {STEPS.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </section>

      <section id="kayit-formu" className="landing-form">
        <h2>Restoranını kaydet</h2>
        {loggedIn ? (
          <p className="card">
            Bu tarayıcıda zaten giriş yapılmış. <Link href="/">Panele git →</Link>
          </p>
        ) : null}
        <SignupForm
          onAuthed={({ token }) => {
            session.set(token);
            // Kayıt biter bitmez restoran paneline
            router.push("/ayarlar");
          }}
          onLogin={() => router.push("/")}
        />
      </section>

      <footer className="landing-footer muted small">
        © ÜFF · Sorular için panelden bize yazabilirsin.
      </footer>
    </div>
  );
}
