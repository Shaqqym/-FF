import { LAUNCH_CITY, ORDER_STATUS_LABELS_TR } from "@uff/shared";

const sections: string[] = ["Gelen siparişler (canlı)", "Menü ve fiyatlar", "Çalışma saatleri", "Kuryeler", "Hakedişler"];

export default function Home() {
  return (
    <main className="container">
      <h1>ÜFF Restoran Paneli</h1>
      <p className="muted">Siparişleri karşıla, menünü yönet, kuryelerini takip et.</p>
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
