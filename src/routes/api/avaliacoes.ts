import { createFileRoute } from '@tanstack/react-router';
import { respond, preflight } from '@/lib/public-api/http.server';
import { publicSiteReviewsList } from '@/lib/public-api/site.server';
export const Route = createFileRoute('/api/avaliacoes')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  GET: ({ request }) => respond(request, async () => publicSiteReviewsList(), 200, 'erro'),
} } });
