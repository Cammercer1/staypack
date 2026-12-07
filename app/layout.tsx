import type { Metadata } from "next";
import localFont from "next/font/local";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const dmSans = localFont({
  src: "./fonts/dm-sans-latin.woff2",
  weight: "100 1000",
  display: "swap",
  fallback: ["system-ui", "Arial", "sans-serif"],
  variable: "--font-sans",
});

const fraunces = localFont({
  src: "./fonts/fraunces-latin.woff2",
  weight: "100 900",
  display: "swap",
  fallback: ["Georgia", "serif"],
  variable: "--font-display",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://staypack.app"),
  title: {
    default: "StayPack | Branded property reports",
    template: "%s | StayPack",
  },
  description:
    "Create polished, data-backed property reports and marketing collateral in your agency's branding.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${dmSans.variable} ${fraunces.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}<Toaster richColors /></body>
    </html>
  );
}
