import type { Metadata } from "next";
import { PanelShell } from "@/components/PanelShell";
import "./globals.css";

export const metadata: Metadata = {
  title: "ÜFF'LETEN · Restoran Paneli",
  description: "Siparişleri karşıla, menünü yönet, kazancını takip et.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr">
      <body>
        <PanelShell>{children}</PanelShell>
      </body>
    </html>
  );
}
