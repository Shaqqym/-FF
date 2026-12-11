import type { Metadata } from "next";
import { Landing } from "@/components/Landing";

export const metadata: Metadata = {
  title: "ÜFF'LETEN · Restoranını ÜFF'e ekle",
  description: "Isparta'nın yemek sipariş uygulaması ÜFF'e restoranını ücretsiz kaydet, hemen sipariş almaya başla.",
};

export default function KayitPage() {
  return <Landing />;
}
