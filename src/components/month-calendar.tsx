import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { dayOverview, monthWeeks, shiftMonth } from "@/lib/calendar-month";
import { formatDate, origin, displayGuestName, plural, type Reservation } from "@/lib/management";
import type { Tables } from "@/integrations/supabase/types";

type Room = Tables<"rooms">;
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** Solid colors matching the calendar legend dots. */
const BARS: Record<string, string> = { hospedado: "bg-destructive", confirmada: "bg-primary", pre_reserva: "bg-warning", bloqueio: "bg-foreground/50" };

/** Classic month view (Booking/Airbnb style) over the exact reservations, colors and today-only housekeeping already used by the room grid. Check-in/check-out hours come from Site & Galeria settings, never hardcoded. */
export function MonthCalendar({
  rooms,
  reservations,
  today,
  styles,
  housekeeping,
  onOpen,
  checkinTime,
  checkoutTime,
}: {
  rooms: Room[];
  reservations: Reservation[];
  today: string;
  styles: Record<string, string>;
  housekeeping: (room: Room, date: string) => string | null;
  onOpen: (id: string) => void;
  checkinTime?: string | null;
  checkoutTime?: string | null;
}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [roomId, setRoomId] = useState("todos");
  const [selected, setSelected] = useState(today);
  useEffect(() => { setSelected(month === today.slice(0, 7) ? today : `${month}-01`); }, [month, today]);
  const shown = roomId === "todos" ? rooms : rooms.filter((r) => r.id === roomId);
  const weeks = useMemo(() => monthWeeks(month), [month]);
  const title = new Date(`${month}-01T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const chip = (r: Reservation) => styles[r.status] ?? styles["confirmada"];
  const roomName = (room: Room) => (shown.length > 1 ? `${room.name} · ` : "");
  const overview = dayOverview(shown, reservations, selected);
  const service = shown.flatMap((room) => { const state = overview.occupied.some((o) => o.room.id === room.id) ? null : housekeeping(room, selected); return state ? [{ room, state }] : []; });

  return <div className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => setMonth((m) => shiftMonth(m, -1))}><ChevronLeft className="h-4 w-4" /></Button>
        <p className="min-w-40 text-center text-base font-semibold capitalize" aria-live="polite">{title}</p>
        <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => setMonth((m) => shiftMonth(m, 1))}><ChevronRight className="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" onClick={() => setMonth(today.slice(0, 7))}>Mês atual</Button>
      </div>
      <div className="space-y-1"><Label htmlFor="month-room">Quarto</Label><select id="month-room" className="h-9 w-full rounded-md border bg-background px-3 text-sm sm:w-64" value={roomId} onChange={(e) => setRoomId(e.target.value)}><option value="todos">Todos os quartos</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
    </div>
    <div className="overflow-hidden rounded-md border bg-card">
      <div className="grid grid-cols-7 border-b bg-muted/50 text-center text-xs font-medium">{WEEKDAYS.map((d) => <div key={d} className="py-2">{d}</div>)}</div>
      {weeks.map((week, w) => <div key={w} className="grid grid-cols-7">{week.map((date, i) => {
        if (!date) return <div key={`empty-${w}-${i}`} className="min-h-16 border-b border-r bg-muted/20 sm:min-h-28" />;
        const day = dayOverview(shown, reservations, date);
        const busy = shown.filter((room) => !day.occupied.some((o) => o.room.id === room.id) && housekeeping(room, date)).length;
        const free = day.free - busy;
        const isSelected = date === selected;
        return <div key={date} className={`relative min-h-16 border-b border-r p-1 sm:min-h-28 ${isSelected ? "bg-accent/40 ring-2 ring-inset ring-primary" : ""}`}>
          <button type="button" className="absolute inset-0" aria-label={`${formatDate(date)}: ${plural(day.occupied.length, "ocupado", "ocupados")}, ${plural(free, "livre", "livres")}`} aria-pressed={isSelected} onClick={() => setSelected(date)} />
          <span className={`pointer-events-none relative inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${date === today ? "bg-primary font-semibold text-primary-foreground" : ""}`}>{Number(date.slice(8))}</span>
          <div className="pointer-events-none relative mt-1 flex flex-col gap-0.5 sm:hidden">{day.occupied.slice(0, 4).map(({ room, reservation }) => <span key={room.id} className={`h-1.5 w-full rounded-full ${BARS[reservation.status] ?? "bg-primary"}`} />)}</div>
          <div className="pointer-events-none relative mt-1 hidden flex-col gap-1 sm:flex">
            {day.occupied.slice(0, 3).map(({ room, reservation }) => <button type="button" key={room.id} onClick={() => onOpen(reservation.id)} className={`pointer-events-auto w-full truncate rounded border px-1.5 py-0.5 text-left text-[11px] ${chip(reservation)} ${reservation.check_in === date ? "font-semibold" : ""}`} title={`${room.name} · ${displayGuestName(reservation)} · ${origin(reservation)}`}>{roomName(room)}{displayGuestName(reservation)}</button>)}
            {day.occupied.length > 3 && <span className="pointer-events-none text-[11px] text-muted-foreground">+{day.occupied.length - 3}</span>}
            {free > 0 && <span className="pointer-events-none text-[11px] text-success">{plural(free, "livre", "livres")}</span>}
          </div>
        </div>;
      })}</div>)}
    </div>
    <section className="rounded-md border bg-card p-4" aria-label="Dia selecionado">
      <h3 className="font-semibold">{new Date(`${selected}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}</h3>
      <p className="text-xs text-muted-foreground">{plural(overview.occupied.length, "ocupado", "ocupados")} · {plural(overview.free - service.length, "livre", "livres")} de {shown.length}</p>
      <ul className="mt-3 space-y-2">
        {overview.occupied.map(({ room, reservation }) => <li key={room.id}><Button variant="ghost" className={`h-auto w-full flex-col items-start gap-0.5 rounded border px-3 py-2 text-left ${chip(reservation)}`} onClick={() => onOpen(reservation.id)}><span className="w-full truncate text-sm font-semibold">{room.name} · {displayGuestName(reservation)}</span><span className="w-full truncate text-xs">{origin(reservation)} · {formatDate(reservation.check_in)} → {formatDate(reservation.check_out)}{reservation.check_in === selected ? ` · entrada hoje${checkinTime ? ` a partir das ${checkinTime}` : ""}` : ""}</span></Button></li>)}
        {service.map(({ room, state }) => <li key={room.id} className="rounded border bg-muted px-3 py-2 text-sm text-muted-foreground">{room.name} · {state}</li>)}
        {overview.departures.map(({ room, reservation }) => <li key={`out-${reservation.id}`}><Button variant="ghost" className="h-auto w-full justify-start rounded border border-dashed px-3 py-2 text-left text-xs text-muted-foreground" onClick={() => onOpen(reservation.id)}>{reservation.status === "bloqueio" ? "Fim do bloqueio" : "Saída (check-out)"}: {room.name} · {displayGuestName(reservation)}{reservation.status !== "bloqueio" && checkoutTime ? ` · até ${checkoutTime}` : ""} — quarto livre para nova entrada</Button></li>)}
        {overview.occupied.length === 0 && service.length === 0 && <li className="text-sm text-success">Todos os quartos livres nesta data.</li>}
      </ul>
    </section>
  </div>;
}
