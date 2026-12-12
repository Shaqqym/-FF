import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ÜFF Yönetim Paneli",
  robots: { index: false, follow: false },
  description: "ÜFF restoranlarının sipariş, kazanç ve performansı.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
