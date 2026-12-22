import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Libre_Caslon_Display, Libre_Caslon_Text } from "next/font/google";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BottomNav } from "@/components/BottomNav";
import "./globals.css";

const caslonDisplay = Libre_Caslon_Display({ subsets: ["latin"], weight: "400", variable: "--font-caslon-display", display: "swap" });
const caslonText = Libre_Caslon_Text({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--font-caslon-text", display: "swap" });
const instrument = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Valley Living — Property. Technology. Design.", template: "%s — Valley Living" },
  description:
    "Valley Living brings together property photography, interactive 3D visualisation and a curated marketplace of homes, apartments, student and commercial property across the UK.",
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = { themeColor: "#343a35", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${caslonDisplay.variable} ${caslonText.variable} ${instrument.variable}`}>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:bg-paper focus:px-4 focus:py-2">
          Skip to content
        </a>
        <Header />
        <main id="main">{children}</main>
        <Footer />
        <BottomNav />
      </body>
    </html>
  );
}
