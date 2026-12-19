import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";

// Andika is drawn for new readers; its name is Swahili for "write".
const andika = localFont({
  variable: "--font-andika",
  src: [
    { path: "./fonts/andika-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/andika-latin-700-normal.woff2", weight: "700" },
  ],
});

const hanken = localFont({
  variable: "--font-hanken",
  src: "./fonts/hanken-grotesk-latin-wght-normal.woff2",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "Student Center",
  description:
    "Student Center scholarship evaluation platform — manage applications, score candidates objectively, and select the most deserving Grade 9 students.",
};

// Tints the browser/OS chrome around the installed app window.
export const viewport: Viewport = {
  themeColor: "#17523A",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${andika.variable} ${hanken.variable} h-full`}
      suppressHydrationWarning
    >
      <body className="h-full flex antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
