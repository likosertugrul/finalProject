import type { Metadata, Viewport } from "next";
import { Overpass, Saira_Stencil } from "next/font/google";
import "./globals.css";

// Overpass yol levhası yazısından, Saira Stencil zemine boyanan şablon rakamlardan gelir.
const sans = Overpass({ variable: "--font-overpass", subsets: ["latin", "latin-ext"] });
const stencil = Saira_Stencil({ variable: "--font-stencil-one", weight: "700", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ParkNet",
  description: "İstanbul'da aracına uygun boş otoparkı bul.",
};
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e6eae8" },
    { media: "(prefers-color-scheme: dark)", color: "#191b1a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr" className={`${sans.variable} ${stencil.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
