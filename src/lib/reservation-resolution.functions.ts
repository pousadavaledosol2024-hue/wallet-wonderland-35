import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
export const resolveReservation = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(input => z.discriminatedUnion('action', [
  z.object({ action: z.literal('move'), id: z.string().uuid(), room: z.string().uuid(), oldRoomStatus: z.enum(['limpeza','disponivel']) }),
  z.object({ action: z.literal('merge'), keep: z.string().uuid(), duplicate: z.string().uuid(), total: z.number().finite().min(0).max(1000000) }),
]).parse(input)).handler(async ({ context, data }) => {
  const result = data.action === 'move'
    ? await context.supabase.rpc('move_reservation_room', { _reservation: data.id, _room: data.room, _old_room_status: data.oldRoomStatus })
    : await context.supabase.rpc('merge_reservations', { _keep: data.keep, _duplicate: data.duplicate, _total: data.total });
  if (result.error) throw new Error(result.error.message);
  return { ok: true };
});
