import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Guest } from "@/lib/guests";

export type ReservationGuest = { id: string; reservation_id: string; guest_id: string; is_primary: boolean; created_at: string; guest: Guest };

/** FNRH occupants linked to one reservation, titular first. */
export const reservationGuestsOptions = (reservationId: string | undefined) => queryOptions({
  queryKey: ["reservation-guests", reservationId],
  enabled: Boolean(reservationId),
  queryFn: async () => {
    if (!reservationId) return [];
    const { data, error } = await supabase.from("reservation_guests").select("id, reservation_id, guest_id, is_primary, created_at, fnrh_snapshot, guest:guests(*)").eq("reservation_id", reservationId).order("is_primary", { ascending: false }).order("created_at");
    if (error) throw error;
    return (data ?? []).map(row => ({ ...row, guest: { ...row.guest, ...(row.fnrh_snapshot as unknown as Partial<Guest> ?? {}) } })) as unknown as ReservationGuest[];
  },
});

/** Age in full years at the reference date; null when the birth date is unknown. */
export function guestAge(birthDate: string | null | undefined, ref: Date): number | null {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  let age = ref.getFullYear() - y;
  if (ref.getMonth() + 1 < m || (ref.getMonth() + 1 === m && ref.getDate() < d)) age -= 1;
  return age >= 0 ? age : null;
}

/** FNRH group: minors are children for registration purposes. */
export const ageGroup = (age: number | null): "Adulto" | "Criança" | null => age === null ? null : age < 18 ? "Criança" : "Adulto";
