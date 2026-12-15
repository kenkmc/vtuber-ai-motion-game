import { NextRequest, NextResponse } from 'next/server';
import { saveSharedMedia } from '@/lib/shareStore';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const customId = (formData.get('id') as string | null)?.trim();

    if (!file) {
      return NextResponse.json({ error: '缺少影音檔案' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 限制單檔最大 35MB（本機／區網伺服器），Vercel 環境前端會自動對 <= 4MB 檔案啟用此 HTTPS 備援通道
    if (buffer.byteLength > 35 * 1024 * 1024) {
      return NextResponse.json({ error: '檔案超過暫存上限，請使用 WebRTC P2P 通道傳輸' }, { status: 413 });
    }

    const id =
      customId && /^[a-zA-Z0-9_-]{6,36}$/.test(customId)
        ? customId
        : `clip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

    const saved = saveSharedMedia({
      id,
      buffer,
      mimeType: file.type || 'video/mp4',
      fileName: file.name || `jcmkec-vtuber-${id}.mp4`,
    });

    return NextResponse.json({
      id: saved.id,
      fileName: saved.fileName,
      mimeType: saved.mimeType,
      size: buffer.byteLength,
      expiresAt: saved.expiresAt,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '上傳暫存失敗';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
