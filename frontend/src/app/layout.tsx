import type { Metadata } from "next";
import { Inter, Lora } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const lora = Lora({
  subsets: ["latin"],
  variable: "--font-lora",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Policy Copilot",
  description: "Enterprise policy and compliance RAG assistant",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${lora.variable} dark`}>
      <body className="min-h-screen bg-bg text-text font-sans text-[14px] antialiased selection:bg-accent-soft selection:text-text">
        {children}
      </body>
    </html>
  );
}