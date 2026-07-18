import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RealDoor LA — Document readiness, with evidence",
  description:
    "A synthetic-only research prototype that helps people understand and prepare LIHTC application documents without making housing decisions.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
