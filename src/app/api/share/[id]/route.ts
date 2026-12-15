import { NextRequest, NextResponse } from 'next/server';
import { deleteSharedMedia, getSharedMedia } from '@/lib/shareStore';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const item = getSharedMedia(id);

  if (!item) {
    return NextResponse.json(
      { error: '此分享檔案不存在或已超過 10 分鐘自動過期' },
      { status: 404 }
    );
  }

  const isMetaOnly = req.nextUrl.searchParams.get('meta') === '1';
  if (isMetaOnly) {
    return NextResponse.json({
      id: item.id,
      fileName: item.fileName,
      mimeType: item.mimeType,
      size: item.buffer.byteLength,
      expiresAt: item.expiresAt,
    });
  }

  const safeFileName = encodeURIComponent(item.fileName);
  return new NextResponse(new Uint8Array(item.buffer), {
    status: 200,
    headers: {
      'Content-Type': item.mimeType,
      'Content-Length': String(item.buffer.byteLength),
      'Content-Disposition': `inline; filename="${safeFileName}"; filename*=UTF-8''${safeFileName}`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  deleteSharedMedia(id);
  return NextResponse.json({ ok: true });
}
