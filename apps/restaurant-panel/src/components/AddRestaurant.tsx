"use client";

import { useRouter } from "next/navigation";
import { SignupForm } from "./AuthScreen";
import { usePanel } from "./PanelProvider";

/** Aynı hesaba (aynı e-posta, telefon ve şifre) yeni restoran ekleme sayfası */
export function AddRestaurant() {
  const { owner, restaurants, setAccount } = usePanel();
  const router = useRouter();

  return (
    <>
      <div className="page-head">
        <h1>Yeni restoran ekle</h1>
        <p className="muted">
        Yeni restoran {owner.email ?? owner.phone} hesabına eklenir; aynı e-posta, telefon ve şifreyle girersin. Şu an
        bu hesapta {restaurants.length} restoran var. Eklediğin restoranlar arasında sol menüden geçiş yapabilirsin.
        Her restoranın menüsü, siparişleri ve kazancı ayrı tutulur.
        </p>
      </div>
      <SignupForm
        onAdded={(account) => {
          setAccount(account);
          router.push("/ayarlar");
        }}
        onCancel={() => router.back()}
      />
    </>
  );
}
