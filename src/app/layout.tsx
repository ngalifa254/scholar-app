import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";
import { getStaffSession } from "@/lib/staff-auth";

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

// Reading the session here is what makes the user menu possible, and it is why
// every page renders on demand. getStaffSession is cached per request, so the
// pages below reuse this one lookup rather than making their own.
//
// It is also where the resolved permissions enter the browser, once, for the
// components that decide which buttons to draw. They are checked again on the
// server by every action and page that acts on one; see PermissionProvider.
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getStaffSession();
  const user = session
    ? {
        email: session.email,
        displayName: session.displayName,
        role: session.role,
      }
    : null;
  const permissions = session ? [...session.permissions] : [];

  return (
    <html
      lang="en"
      className={`${andika.variable} ${hanken.variable} h-full`}
      suppressHydrationWarning
    >
      <body className="h-full flex antialiased">
        <AppShell user={user} permissions={permissions}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
