import { createFileRoute } from '@tanstack/react-router';
import { bookingSchema } from '@/lib/public-api/contract';
import { plural } from '@/lib/plural';
import { petsRefusalMessage } from '@/lib/public-api/site-compat';
import { ApiError, respond, preflight, readBody, verifyQuote } from '@/lib/public-api/http.server';
export const Route = createFileRoute('/api/public/reservations')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  POST: ({ request }) => respond(request, async () => {
    const body = bookingSchema.parse(await readBody(request));
    const quote = await verifyQuote(body.quote_token);
    // A valid HMAC quote authorizes only this exact stay, price and account.
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const g = quote.stay.guests;
    const petsRefusal = petsRefusalMessage(g.petSmall + g.petMedium + g.petLarge);
    if (petsRefusal) throw new ApiError(400, petsRefusal);
    const { error } = await supabaseAdmin.rpc('create_public_pre_reservation', {
      _id: quote.id, _room: quote.stay.room_id, _from: quote.stay.check_in, _to: quote.stay.check_out,
      _guests: g.adults + g.children, _name: body.guest_name, _phone: body.guest_phone, _email: body.guest_email,
      _notes: [body.notes, `${plural(g.adults, "adulto", "adultos")}, ${plural(g.children, "criança", "crianças")}; pets: ${plural(g.petSmall, "pequeno", "pequenos")}, ${plural(g.petMedium, "médio", "médios")}, ${plural(g.petLarge, "grande", "grandes")}.`, `Café da manhã: ${quote.stay.breakfast === false ? 'não' : 'sim'}`].filter(Boolean).join('\n'),
      _total: quote.total, _revision: quote.revision,
    });
    if (error) {
      if (error.code === '23P01') throw new ApiError(409, 'Datas indisponíveis. Consulte novamente.');
      if (error.code === '40001') throw new ApiError(409, 'As tarifas mudaram. Consulte novamente.');
      if (error.code === '22023') throw new ApiError(400, 'Pré-reserva inválida.');
      throw new ApiError(503, 'Não foi possível salvar. Tente novamente com a mesma cotação.');
    }
    // Never echo contact information, internal reservation ids or payment data.
    return { accepted: true, status: 'pre_reserva' };
  }, 201),
} } });
