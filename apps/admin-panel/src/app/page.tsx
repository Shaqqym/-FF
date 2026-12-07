import { LAUNCH_CITY, ORDER_STATUS_LABELS_TR } from "@uff/shared";

const sections: string[] = ["Şehirler ve bölgeler", "Restoran başvuruları", "Tüm siparişler", "Komisyon ve ödemeler", "Kullanıcılar"];

export default function Home() {
  return (
    <main className="container">
      <h1 className="brand-title">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/uff-logo.svg" alt="ÜFF" className="brand-logo" />
        Yönetim Paneli
      </h1>
      <p className="muted">Platform yönetimi: şehirler, restoranlar, siparişler.</p>
      <p className="muted">Açılış şehri: {LAUNCH_CITY.name}</p>

      <h2>Yapılacak bölümler</h2>
      <ul>
        {sections.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>

      <h2>Sipariş durumları</h2>
      <ul>
        {Object.entries(ORDER_STATUS_LABELS_TR).map(([key, label]) => (
          <li key={key}>
            <code>{key}</code> {label}
          </li>
        ))}
      </ul>
    </main>
  );
}
