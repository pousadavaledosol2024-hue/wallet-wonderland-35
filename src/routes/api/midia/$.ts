import { createFileRoute } from '@tanstack/react-router';
import { galleryMediaName, roomMediaPath } from '@/lib/public-api/site-compat';
import { PUBLIC_ACCOUNT } from '@/lib/public-api/site.server';
// Publishes only website gallery/cover/logo files and photos linked to a room; every other private object stays inaccessible.
export const Route = createFileRoute('/api/midia/$')({ server: { handlers: {
  GET: async ({ params }) => {
    const path = decodeURIComponent(params._splat ?? '');
    const [account, ...rest] = path.split('/'); const relative = rest.join('/');
    const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    if (account !== PUBLIC_ACCOUNT || !(galleryMediaName.test(relative) || roomMediaPath.test(relative))) return notFound();
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    if (roomMediaPath.test(relative)) { const { data } = await supabaseAdmin.from('rooms').select('id').eq('user_id', PUBLIC_ACCOUNT).contains('photo_paths', [path]).limit(1); if (!data?.length) return notFound(); }
    const { data, error } = await supabaseAdmin.storage.from('site-gallery').download(path);
    if (error || !data) return notFound();
    const ext = path.split('.').pop(); const type = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    return new Response(data, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*' } });
  },
} } });
