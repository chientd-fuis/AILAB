import "./globals.css";
import type { Metadata, Viewport } from "next";
import { LangProvider } from "@/components/I18n";
import { getLang } from "@/lib/i18n/server";
// Font nằm sẵn trong node_modules (Fontsource, có tiếng Việt): build không phải tải từ Google Fonts,
// và vẫn phục vụ cùng app như trước.
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";

export const metadata: Metadata = { title: "AILAB", description: "Workspace cá nhân", appleWebApp: { capable: true, title: "AILAB", statusBarStyle: "black-translucent" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#081b3f" };


export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang}>
      <body>
        <LangProvider lang={lang}>
        <div className="bg" aria-hidden="true" />
        <div className="bg-vignette" aria-hidden="true" />
        {children}
        </LangProvider>
      </body>
    </html>
  );
}
