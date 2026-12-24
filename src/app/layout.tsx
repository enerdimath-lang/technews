import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const font = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-schibsted" });

export const metadata: Metadata = {
  title: { default: "Command Center", template: "%s · Command Center" },
  description: "My daily tech brief, opportunity hub, growth gym and portfolio launcher.",
  robots: { index: false, follow: false },
  // Lets a phone install the app on its home screen ("Add to Home Screen").
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "Command Center", statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f8f7f4" }, { media: "(prefers-color-scheme: dark)", color: "#090d16" }],
};

// Runs before first paint so the page never flashes the wrong theme.
// It also carries over the old "dark"/"light" values, and follows the device setting until a theme is chosen.
const themeScript = `(function(){var d=document.documentElement,t;try{t=localStorage.getItem("theme")}catch(e){}if(t==="dark")t="obsidian";if(t==="light")t="alabaster";if(t!=="alabaster"&&t!=="obsidian"&&t!=="indigo"){try{t=matchMedia("(prefers-color-scheme: dark)").matches?"obsidian":"alabaster"}catch(e){t="alabaster"}}d.dataset.theme=t})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={font.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
