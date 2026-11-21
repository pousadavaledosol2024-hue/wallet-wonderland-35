import { createFileRoute } from '@tanstack/react-router';
import { ApiError, respond, preflight, readBody, snapshot, today } from '@/lib/public-api/http.server';
import { bookingSchema, bookingNotes, petCounts, receiptName, siteQuote } from '@/lib/public-api/site-compat';
import { accountSettings, notifyOwner, PUBLIC_ACCOUNT } from '@/lib/public-api/site.server';
import { submittedReservationTotal } from '@/lib/reservation-amount';
export const Route = createFileRoute('/api/reservas')({ server: { handlers: {
  OPTIONS: ({ request }) => preflight(request),
  POST: ({ request }) => respond(request, async () => {
    const body = bookingSchema.parse(await readBody(request));
    if (body.checkin < today()) throw new ApiError(400, 'Informe datas atuais ou futuras.');
    const data = await snapshot(body.checkin, body.checkout);
    // Validate stay/availability, but preserve a net quote already supplied by the site.
    // This creates a pending reservation, never a payment or settled revenue.
    // The room is matched by id or, when the id differs, by name; the panel's own id is what gets saved.
    const quote = siteQuote({ ...body, ...petCounts(body.pets) }, data, today());
    if (!quote) throw new ApiError(404, 'Acomodação não encontrada.');
    if (quote.indisponivel_temporariamente) throw new ApiError(409, 'Acomodação em manutenção hoje.');
    if (quote.capacidade_excedida) throw new ApiError(400, 'Capacidade da acomodação excedida.');
    if (!quote.disponivel) throw new ApiError(409, 'Datas indisponíveis');
    const discount = body.cafe_da_manha ? 0 : quote.desconto_sem_cafe;
    const total = submittedReservationTotal(body) ?? (body.cafe_da_manha ? quote.total : quote.total_sem_cafe);
    let proof: string | null = null;
    if (body.comprovante_url) {
      // Accept the reference returned by /api/uploads on any of the panel's hostnames; the file must exist in our private bucket.
      let name = '';
      try { name = decodeURIComponent(new URL(body.comprovante_url, request.url).pathname).replace(/^.*\/api\/uploads\//, ''); } catch { name = ''; }
      if (!receiptName.test(name)) throw new ApiError(400, 'Comprovante inválido. Envie o arquivo por /api/uploads.');
      proof = `${PUBLIC_ACCOUNT}/${name}`;
    }
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    if (proof) { const { data: files } = await supabaseAdmin.storage.from('booking-receipts').list(PUBLIC_ACCOUNT, { search: proof.split('/')[1] ?? '', limit: 1 }); if (!files?.length) throw new ApiError(400, 'Comprovante não encontrado.'); }
    const id = crypto.randomUUID();
    const { error } = await supabaseAdmin.rpc('create_public_pre_reservation', { _id: id, _room: quote.room.id, _from: body.checkin, _to: body.checkout, _guests: body.adultos + body.criancas_0_3 + body.criancas_4_10, _name: body.hospede.nome, _phone: body.hospede.telefone, _email: body.hospede.email, _notes: bookingNotes(body, total, discount), _total: total, _revision: quote.room.revision });
    if (error) {
      if (error.code === '23P01') throw new ApiError(409, 'Datas indisponíveis');
      if (error.code === '40001') throw new ApiError(409, 'As tarifas mudaram. Faça uma nova cotação.');
      if (error.code === '22023') throw new ApiError(400, 'Reserva inválida.');
      throw new ApiError(503, 'Não foi possível salvar a reserva. Tente novamente.');
    }
    const { error: detailError } = await supabaseAdmin.from('reservations').update({ guest_document: body.hospede.cpf.replace(/\D/g, '') || null, payment_proof_path: proof, breakfast: body.cafe_da_manha }).eq('id', id).eq('user_id', PUBLIC_ACCOUNT);
    if (detailError) console.error('Reservation details not saved', detailError.message);
    // The database links the reservation to a client by CPF/e-mail; here we enrich that client with the FNRH fields from the site.
    const { data: linked } = await supabaseAdmin.from('reservations').select('guest_id').eq('id', id).maybeSingle();
    if (linked?.guest_id) {
      const birth = /^\d{4}-\d{2}-\d{2}$/.test(body.hospede.data_nascimento ?? '') ? body.hospede.data_nascimento : undefined;
      const { error: guestError } = await supabaseAdmin.from('guests').update({ ...(birth ? { birth_date: birth } : {}), ...(body.hospede.endereco ? { address: body.hospede.endereco } : {}) }).eq('id', linked.guest_id).eq('user_id', PUBLIC_ACCOUNT);
      if (guestError) console.error('Guest details not saved', guestError.message);
    }
    const settings = await accountSettings().catch(() => ({} as Record<string, string>));
    const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(total);
    await notifyOwner(settings, `Nova pré-reserva: ${body.hospede.nome}, ${quote.room.name}, ${body.checkin} a ${body.checkout}, ${brl}. Confira no painel.`, { id, acomodacao: quote.room.name, checkin: body.checkin, checkout: body.checkout, hospede: body.hospede.nome, telefone: body.hospede.telefone, total });
    return { id, status: 'pendente' };
  }, 201, 'erro'),
} } });
