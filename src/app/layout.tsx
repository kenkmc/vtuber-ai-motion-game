import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'JCMKEC 校園 VTuber 互動廣播台 | AI 表情與手勢動態捕捉',
  description:
    '純瀏覽器端 MediaPipe AI 臉部與手勢即時動態捕捉驅動 JCMKEC 校園 3D VTuber，支援 V 字、比讚、OK、握拳、雙手歡呼與校園互動挑戰！',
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
