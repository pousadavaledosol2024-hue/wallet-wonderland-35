import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { normalizeDocument } from '@/lib/guests';
import type { BookingInput } from './site-compat';

/** A public booking authorizes its own stay's snapshot, never a shared guest edit. */
export async function saveBookingGuestSnapshot(db: SupabaseClient<Database>, account: string, reservationId: string, guest: BookingInput['hospede']) {
  const { data: link, error } = await db.from('reservation_guests').select('id,fnrh_snapshot')
    .eq('user_id', account).eq('reservation_id', reservationId).eq('is_primary', true).single();
  if (error || !link) throw Error('Não foi possível salvar a ficha da reserva.');
  const value = link.fnrh_snapshot;
  const prior = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const { error: writeError } = await db.from('reservation_guests').update({ fnrh_snapshot: {
    ...prior, full_name: guest.nome, document: normalizeDocument(guest.cpf) || null,
    phone: guest.telefone || null, email: guest.email || null,
    ...(guest.data_nascimento ? { birth_date: guest.data_nascimento } : {}),
    ...(guest.endereco ? { address: guest.endereco } : {}),
  } }).eq('id', link.id).eq('user_id', account).eq('reservation_id', reservationId).eq('is_primary', true);
  if (writeError) throw Error('Não foi possível salvar a ficha da reserva.');
}