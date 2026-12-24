import "./globals.css";
import type { Metadata, Viewport } from "next";
// Font nằm sẵn trong node_modules (Fontsource, có tiếng Việt): build không phải tải từ Google Fonts,
// và vẫn phục vụ cùng app như trước.
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";

export const metadata: Metadata = { title: "AILAB", description: "Workspace cá nhân", appleWebApp: { capable: true, title: "AILAB", statusBarStyle: "black-translucent" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#081b3f" };


export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <div className="bg" aria-hidden="true" />
        <div className="bg-vignette" aria-hidden="true" />
        {children}
      </body>
    </html>
  );
}
