import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { LanguageProvider } from "./i18n/LanguageContext";

// Geist, one variable file for every weight, served from our own origin: no
// font request leaves the site. It is not preloaded: a preloaded font that a
// page does not paint within a few seconds makes the browser warn, and the
// subject forbids console warnings.
const sans = localFont({
  src: "./fonts/Geist-Variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-sans",
  preload: false,
});

export const metadata: Metadata = {
  title: "Lumière",
  description: "Public-domain and freely licensed films, streamed while they download.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body>
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
