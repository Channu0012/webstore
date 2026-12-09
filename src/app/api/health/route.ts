import { NextResponse } from 'next/server';
import { isUsingEmulators } from '@/lib/firebase/admin';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'shelfmark',
    emulators: isUsingEmulators(),
    timestamp: new Date().toISOString(),
  });
}
