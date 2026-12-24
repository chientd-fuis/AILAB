import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";

export const metadata: Metadata = { title: "AILAB", description: "Workspace cá nhân", appleWebApp: { capable: true, title: "AILAB", statusBarStyle: "black-translucent" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#081b3f" };

// Font được tải về lúc build và phục vụ cùng app: không gọi fonts.googleapis.com khi mở trang, không nháy chữ.
const sans = Inter({ subsets: ["latin", "vietnamese"], weight: ["400", "500", "600"], variable: "--font-sans", display: "swap" });
const head = Space_Grotesk({ subsets: ["latin", "vietnamese"], weight: ["500", "600", "700"], variable: "--font-head", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin", "vietnamese"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`${sans.variable} ${head.variable} ${mono.variable}`}>
      <body>
        <div className="bg" aria-hidden="true" />
        <div className="bg-vignette" aria-hidden="true" />
        {children}
      </body>
    </html>
  );
}
