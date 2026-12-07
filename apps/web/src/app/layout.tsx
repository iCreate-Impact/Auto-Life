import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./globals.css";
import "./session-shell.css";
import "./menu.css";
import "./garage.css";
import "./hud.css";
import "./results.css";

export const metadata: Metadata = {
  title: "Auto-Life | Phase 0",
  description: "Deterministic browser driving architecture spike",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
