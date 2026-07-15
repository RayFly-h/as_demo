import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "atoms demo — 用一句话生成应用",
  description: "描述需求，多 agent 协作生成可运行应用",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh">
      <body>{children}</body>
    </html>
  );
}
