import type { Metadata } from "next";
import { Overpass, Saira_Stencil } from "next/font/google";
import "./globals.css";

const sans = Overpass({ variable: "--font-overpass", subsets: ["latin", "latin-ext"] });
const stencil = Saira_Stencil({ variable: "--font-stencil-one", weight: "700", subsets: ["latin"] });

export const metadata: Metadata = { title: "ParkNet", description: "İstanbul'da aracına uygun boş otoparkı bul." };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr" className={`${sans.variable} ${stencil.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
