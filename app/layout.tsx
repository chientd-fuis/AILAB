import "./globals.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { title: "AILAB", description: "Workspace cá nhân", appleWebApp: { capable: true, title: "AILAB", statusBarStyle: "black-translucent" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#081b3f" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;600;700&family=JetBrains+Mono:wght@400;500&display=swap"
        />
      </head>
      <body>
        <div className="bg" aria-hidden="true" />
        <div className="bg-vignette" aria-hidden="true" />
        {children}
      </body>
    </html>
  );
}
