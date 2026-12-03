import type { Metadata, Viewport } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./globals.css";
import PwaProvider from "@/components/pwa-provider";
export const viewport: Viewport = { themeColor: "#0f766e", viewportFit: "cover" };
export const metadata: Metadata = {
  title: "LeadLoop | Every lead, one place",
  description:
    "A focused CRM for small businesses: manage enquiries, follow-ups, and your sales pipeline.",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "LeadLoop" },
  icons: { apple: "/pwa/apple-touch-icon.png" },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try { document.documentElement.dataset.theme = localStorage.getItem("leadloop-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); } catch {}`,
          }}
        />
      </head>
      <body>
        <PwaProvider>{children}</PwaProvider>
      </body>
    </html>
  );
}
