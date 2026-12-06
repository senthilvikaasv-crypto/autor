import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Steward — Personal Chief of Staff AI Agent",
  description:
    "Autonomous personal operations agent with Privacy Shield PII redaction, encrypted Personal Vault, and Tiered Human-in-the-Loop Financial Guardrails.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased min-h-screen bg-[#FAF9F6] text-[#1C1917]`}
      >
        {children}
      </body>
    </html>
  );
}
