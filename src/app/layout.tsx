import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'VTuber Live! AI 即時動態捕捉實況互動遊戲',
  description:
    '純瀏覽器端 MediaPipe AI 臉部與手部即時動態捕捉驅動 3D VTuber，支援 VRM 模型上傳與實況主表情挑戰互動遊戲！',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-Hant">
      <body className="min-h-screen antialiased font-sans">{children}</body>
    </html>
  );
}
