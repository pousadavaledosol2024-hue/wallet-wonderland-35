import { createFileRoute } from '@tanstack/react-router';
import { respond, preflight } from '@/lib/public-api/http.server';
import { publicRooms, accountSettings, mediaUrl, PUBLIC_ACCOUNT } from '@/lib/public-api/site.server';
import { configuredBaseRate } from '@/lib/pricing';
import { roomMediaPath } from '@/lib/public-api/site-compat';
export const Route = createFileRoute('/api/acomodacoes')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  GET: ({ request }) => respond(request, async () => { const settings = await accountSettings(); return (await publicRooms()).map(r => {
    const photo = r.photo_paths.find(p => p.startsWith(`${PUBLIC_ACCOUNT}/`) && roomMediaPath.test(p.slice(PUBLIC_ACCOUNT.length + 1)));
    // Capacity is shared by adults and children; at least one adult is always required.
    // Every room can be booked; dates are checked against the calendar by /api/cotacao and /api/reservas.
    return { id: r.id, nome: r.name, categoria: r.room_type, descricao: r.public_description, diaria: configuredBaseRate(Number(r.daily_rate), settings, true), diaria_com_cafe: configuredBaseRate(Number(r.daily_rate), settings, true), diaria_sem_cafe: configuredBaseRate(Number(r.daily_rate), settings, false), capacidade_adultos: r.capacity, capacidade_criancas: Math.max(0, r.capacity - 1), imagem: photo ? mediaUrl(request, photo) : '', comodidades: r.amenities, reservavel: true };
  }); }, 200, 'erro'),
} } });
