import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { TelegramInit } from "@/components/TelegramInit";
import "./globals.css";

export const metadata: Metadata = {
  title: "OnyxVerify",
  description: "Companion site for the OnyxVerify Telegram bot.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // lets env(safe-area-inset-*) report the notch area
  themeColor: "#0b0d12",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {/* Exposes window.Telegram.WebApp when opened as a Mini App; harmless in a normal browser. */}
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        <TelegramInit />
        {children}
      </body>
    </html>
  );
}
