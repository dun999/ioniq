import type { Metadata, Viewport } from "next";
import { Mona_Sans } from "next/font/google";
import { AppFrame } from "@/components/app-frame";
import "./globals.css";
import { Providers } from "./providers";

const mona = Mona_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-mona", display: "swap" });

export const metadata: Metadata = {
  title: "ioniq",
  description: "Send, request and split dollars by @name, with Face ID. No fees, no crypto jargon.",
  applicationName: "ioniq",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "ioniq" },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={mona.variable}>
      <body>
        <AppFrame>
          <Providers>{children}</Providers>
        </AppFrame>
      </body>
    </html>
  );
}
