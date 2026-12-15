import { NextResponse } from 'next/server';
import os from 'os';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const nets = os.networkInterfaces();
    const candidates: string[] = [];

    for (const name of Object.keys(nets)) {
      const list = nets[name];
      if (!list) continue;
      for (const net of list) {
        if (net.family === 'IPv4' && !net.internal) {
          // 優先排列常見校園／家用 Wi-Fi 區網網段 (192.168.x.x / 10.x.x.x / 172.16-31.x.x)
          if (net.address.startsWith('192.168.')) {
            candidates.unshift(net.address);
          } else {
            candidates.push(net.address);
          }
        }
      }
    }

    return NextResponse.json({ lanIp: candidates[0] ?? null, allIps: candidates });
  } catch {
    return NextResponse.json({ lanIp: null, allIps: [] });
  }
}
