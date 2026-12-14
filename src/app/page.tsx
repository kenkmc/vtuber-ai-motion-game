'use client';

import dynamic from 'next/dynamic';

const VTuberGameApp = dynamic(() => import('@/components/VTuberGameApp'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#090714] text-white gap-4">
      <div className="relative w-16 h-16">
        <div className="absolute inset-0 rounded-full border-4 border-fuchsia-500/25" />
        <div className="absolute inset-0 rounded-full border-4 border-t-fuchsia-400 border-r-cyan-400 animate-spin" />
      </div>
      <div className="text-lg font-bold tracking-wider bg-gradient-to-r from-pink-400 via-purple-300 to-cyan-300 bg-clip-text text-transparent">
        正在準備 3D 虛擬直播舞台與 AI 動捕引擎...
      </div>
      <p className="text-xs text-slate-400">所有影像推論皆於瀏覽器本地執行，絕不上傳伺服器</p>
    </div>
  ),
});

export default function HomePage() {
  return <VTuberGameApp />;
}
