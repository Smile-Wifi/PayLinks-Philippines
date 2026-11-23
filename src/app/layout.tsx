import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PayLink PH · Merchant Dashboard",
  description: "GCash payment matching with unique centavo tags — PesoMatch Gateway",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
