import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import { PretendardFont } from "@/components/PretendardFont";
import "./globals.css";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "비모 (Vimo)",
  description: "인스타 릴스를 1탭으로 편집 가능한 AI 마크다운 메모장으로 변환합니다.",
  icons: {
    icon: "/vimo-favicon.png",
    apple: "/apple-icon.png",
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
