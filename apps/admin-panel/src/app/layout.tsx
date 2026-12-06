import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ÜFF Yönetim Paneli",
  description: "Platform yönetimi: şehirler, restoranlar, siparişler.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
