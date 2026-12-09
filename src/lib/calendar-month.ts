/** Shared calendar lookups: the room grid and the monthly calendar read the same reservations through these helpers. */
type Stay = { room_id: string | null; check_in: string; check_out: string };

/** The stay occupying a room on a date. Check-out is exclusive: the departure day is free for the next guest. */
export function stayOn<T extends Stay>(stays: T[], roomId: string, date: string): T | undefined {
  return stays.find((r) => r.room_id === roomId && r.check_in <= date && r.check_out > date);
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Weeks of a month ("YYYY-MM"), Sunday first; days outside the month are null. */
export function monthWeeks(month: string): (string | null)[][] {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array<null>(first).fill(null), ...Array.from({ length }, (_, i) => iso(y, m, i + 1))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

/** Moves a "YYYY-MM" month by n months. */
export function shiftMonth(month: string, n: number) {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1));
  return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, 1).slice(0, 7);
}

/** What a day shows in the monthly calendar: who occupies each room, who leaves that morning, and how many rooms are free. */
export function dayOverview<R extends { id: string }, T extends Stay>(rooms: R[], stays: T[], date: string) {
  const occupied = rooms.flatMap((room) => { const reservation = stayOn(stays, room.id, date); return reservation ? [{ room, reservation }] : []; });
  const departures = rooms.flatMap((room) => stays.filter((r) => r.room_id === room.id && r.check_out === date).map((reservation) => ({ room, reservation })));
  return { occupied, departures, free: rooms.length - occupied.length };
}

/**
 * Sufixo da linha de uma reserva no dia selecionado do calendário mensal.
 * "entrada hoje" só vale quando o dia selecionado é o dia atual; em outro dia
 * a data do check-in já está na linha, então só fica o horário de entrada.
 */
export function calendarEntryLabel(checkIn: string, selected: string, today: string, checkinTime?: string | null): string {
  if (checkIn !== selected) return "";
  const time = checkinTime ? ` a partir das ${checkinTime}` : "";
  return selected === today ? ` · entrada hoje${time}` : ` · entrada${time}`;
}
