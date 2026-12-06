export type Occupancy = { id: string; room_id: string; check_in: string; check_out: string; status: string };
export const holdsRoom = (r: Occupancy) => ['pre_reserva', 'confirmada', 'hospedado', 'bloqueio'].includes(r.status);
export const overlaps = (a: Occupancy, b: Occupancy) => a.id !== b.id && a.room_id === b.room_id && holdsRoom(a) && holdsRoom(b) && a.check_in < b.check_out && b.check_in < a.check_out;
export function conflictsFor<T extends Occupancy>(r: Occupancy, rows: T[]) { return rows.filter(other => overlaps(r, other)); }
export function conflictPairs<T extends Occupancy>(rows: T[]) {
  return rows.flatMap((a, i) => rows.slice(i + 1).filter(b => overlaps(a, b)).map(b => ({ a, b })));
}
