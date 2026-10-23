import { createFileRoute } from '@tanstack/react-router';
import { dateBlocked, maintenanceToday } from '@/lib/public-api/contract';
import { respond, preflight, period, snapshot, today } from '@/lib/public-api/http.server';
export const Route = createFileRoute('/api/public/rooms')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  GET: ({ request }) => respond(request, async () => {
    const { from, to } = period(request); const data = await snapshot(from, to); const now = today();
    return { rooms: data.rooms.map(({ revision, maintenance, ...room }) => ({ ...room, available: !dateBlocked({ ...room, revision, maintenance }, data.blocks, from, to) && !maintenanceToday({ ...room, revision, maintenance }, from, now) })), currency: 'BRL' };
  }),
} } });
