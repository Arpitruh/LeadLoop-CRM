import type { Metadata, Viewport } from "next";
import "./globals.css";
import PwaProvider from "@/components/pwa-provider";
export const viewport:Viewport={themeColor:"#0f766e",viewportFit:"cover"};
export const metadata: Metadata = { title: "LeadLoop | Every lead, one place", description: "A focused CRM for small businesses: manage enquiries, follow-ups, and your sales pipeline.", appleWebApp:{capable:true,statusBarStyle:"default",title:"LeadLoop"},icons:{apple:"/pwa/apple-touch-icon.png"} };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><PwaProvider>{children}</PwaProvider></body></html>;
}
