import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ÜFF Restoran Paneli",
  description: "Siparişleri karşıla, menünü yönet, kuryelerini takip et.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
