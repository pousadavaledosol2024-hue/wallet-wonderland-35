import { createFileRoute } from '@tanstack/react-router';
import { respond, preflight } from '@/lib/public-api/http.server';
import { accountSettings, galleryFiles, mediaUrl, PUBLIC_ACCOUNT } from '@/lib/public-api/site.server';
import { readGalleryUrls } from '@/lib/admin-config';
import { isGalleryPhoto } from '@/lib/public-api/site-compat';
export const Route = createFileRoute('/api/galeria')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  GET: ({ request }) => respond(request, async () => {
    const [files, settings] = await Promise.all([galleryFiles(), accountSettings()]);
    const uploaded = files.filter(f => isGalleryPhoto(f.name)).map(f => ({ id: f.id, url: mediaUrl(request, `${PUBLIC_ACCOUNT}/${f.name}`) }));
    const external = readGalleryUrls(settings).map(url => ({ id: `url-${btoa(url).replace(/[^a-zA-Z0-9]/g, '').slice(-24)}`, url }));
    return [...uploaded, ...external].map((photo, index) => ({ ...photo, legenda: '', ordem: index + 1 }));
  }, 200, 'erro'),
} } });
