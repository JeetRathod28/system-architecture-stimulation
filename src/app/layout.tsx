import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import { Header } from "@/components/site/header";
import "./globals.css";

// Next.js has no fallback measurements for this font, and warns on every page unless told not to look for them.
const atkinson = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-atkinson", adjustFontFallback: false });

export const metadata: Metadata = {
  title: { default: "Breakpoint: a system design simulator", template: "%s | Breakpoint" },
  description: "Build a system, send it traffic, watch it break and learn how to fix it.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={atkinson.variable}>
      <body>
        <Header />
        {children}
      </body>
    </html>
  );
}
