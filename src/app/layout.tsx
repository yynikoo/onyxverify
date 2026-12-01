import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Intro } from "@/components/Intro";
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

// Runs before first paint: hide the intro if it was already shown this session (or motion is reduced),
// so returning visitors don't see a black flash.
const introCheck = `try{if(sessionStorage.getItem("onyx-intro-seen")==="1"||matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.classList.add("intro-seen")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: introCheck }} />
      </head>
      <body>
        {/* Exposes window.Telegram.WebApp when opened as a Mini App; harmless in a normal browser. */}
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        <TelegramInit />
        <Intro />
        {children}
      </body>
    </html>
  );
}
