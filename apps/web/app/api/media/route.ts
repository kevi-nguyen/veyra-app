import { type NextRequest, NextResponse } from 'next/server';

import { createPublicSupabaseClient } from '../../../src/lib/supabase-server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get('path');
  if (!path || path.length > 1024 || path.includes('..')) {
    return NextResponse.json({ error: 'Invalid media path.' }, { status: 400 });
  }
  try {
    const supabase = createPublicSupabaseClient();
    const { data, error } = await supabase.storage.from('media').createSignedUrl(path, 5 * 60);
    if (error || !data.signedUrl) {
      return NextResponse.json({ error: 'Media not found.' }, { status: 404 });
    }
    const response = NextResponse.redirect(data.signedUrl, 307);
    response.headers.set('Cache-Control', 'public, max-age=240, stale-while-revalidate=60');
    return response;
  } catch {
    return NextResponse.json({ error: 'Media unavailable.' }, { status: 503 });
  }
}
