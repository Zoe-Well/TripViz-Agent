import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TripWeaver - 智能旅游攻略",
  description:
    "基于AI的交互式旅游攻略生成工具，输入偏好即可获得个性化城市游玩地图与行程单",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full bg-gray-50 text-gray-800 flex flex-col">
        {children}
      </body>
    </html>
  );
}
