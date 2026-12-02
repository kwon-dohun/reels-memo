import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import { PretendardFont } from "@/components/PretendardFont";
import "./globals.css";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://vimo-memo.vercel.app"),
  title: "비모 (Vimo)",
  description: "Video + Memo — 릴스·쇼츠를 1탭으로 편집 가능한 AI 마크다운 메모장으로",
  icons: {
    icon: "/vimo-favicon.png",
    apple: "/apple-icon.png",
  },
  openGraph: {
    title: "비모 (Vimo)",
    description: "Video + Memo — 릴스·쇼츠를 1탭으로 편집 가능한 AI 마크다운 메모장으로",
    url: "https://vimo-memo.vercel.app",
    siteName: "비모 (Vimo)",
    locale: "ko_KR",
    type: "website",
    images: [
      {
        url: "/vimo-og.png",
        width: 1200,
        height: 630,
        alt: "비모 (Vimo) 캐릭터",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "비모 (Vimo)",
    description: "Video + Memo — 릴스·쇼츠를 1탭으로 편집 가능한 AI 마크다운 메모장으로",
    images: ["/vimo-og.png"],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "비모",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F8F7F4",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      style={{ backgroundColor: "#F8F7F4" }}
      className={`${geistMono.variable} h-full`}
    >
      <head>
        <link
          rel="preconnect"
          href="https://cdn.jsdelivr.net"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-full bg-[#F8F7F4] text-[#1C1B18]">
        <PretendardFont />
        {children}
      </body>
    </html>
  );
}
