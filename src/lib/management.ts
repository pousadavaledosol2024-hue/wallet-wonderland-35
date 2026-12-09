import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Reservation = Tables<"reservations">;
export const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const todayISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export const dateISO = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const formatDate = (date: string) => date.split("-").reverse().join("/");
export const blocksDates = (r: Reservation) => ["pre_reserva", "confirmada", "hospedado", "bloqueio"].includes(r.status);
/** "1 reserva" / "2 reservas": singular only for exactly one. */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Check-in/check-out hours from Site & Galeria settings (HH:MM); null when not configured. Values are never hardcoded here. */
export const stayHours = (settings: Record<string, string> | null | undefined) => {
  const time = (value: string | undefined) => {
    const t = (value ?? "").trim();
    return /^\d{2}:\d{2}(:\d{2})?$/.test(t) ? t.slice(0, 5) : null;
  };
  return { checkin: time(settings?.["checkin_time"]), checkout: time(settings?.["checkout_time"]) };
};
type NamedStay = Pick<
  Reservation,
  "guest_name" | "guest_id" | "import_feed_id" | "source" | "status"
>;
/** Imported channel stays carry no guest name: the channel only sends "Reserved", so the sync stores "Reserva · <canal>". */
export const isUnnamedChannelStay = (r: NamedStay) =>
  !r.guest_id &&
  Boolean(r.import_feed_id) &&
  r.status !== "bloqueio" &&
  /^Reserva · /.test(r.guest_name ?? "");
/** Display name for a stay; unnamed channel stays say so instead of showing the generic import label. */
export const displayGuestName = (r: NamedStay) => {
  if (!isUnnamedChannelStay(r)) return r.guest_name;
  const channel =
    r.guest_name.replace(/^Reserva · /, "").trim() ||
    (r.source ?? "").replace(/^iCal · /, "").trim() ||
    "canal";
  return `Reserva via ${channel} · sem nome informado`;
};
type BlockLike = Pick<Reservation, "status" | "import_feed_id">;
/** Any unavailability row: dates are occupied, but it is not a guest, an arrival or revenue. */
export const isBlock = (r: Pick<Reservation, "status">) => r.status === "bloqueio";
/** A block imported from a channel calendar (Booking.com, Airbnb…), as opposed to one typed in by the team. */
export const isChannelBlock = (r: BlockLike) => r.status === "bloqueio" && Boolean(r.import_feed_id);
/** Guest stays still to arrive or to be confirmed. Blocks of any kind are never listed as arrivals. */
export const pendingArrivals = <T extends Pick<Reservation, "status" | "check_out">>(reservations: T[], today: string) => reservations.filter((r) => ["pre_reserva", "confirmada"].includes(r.status) && r.check_out >= today);
export const origin = (r: Reservation) => isChannelBlock(r) ? `Bloqueio de canal${(r.source ?? "").replace(/^iCal/i, "")}` : r.status === "bloqueio" ? "Bloqueio manual" : /ical/i.test(r.source ?? "") ? r.source || "iCal" : r.source || "Direta";
export const managementOptions = queryOptions({
  queryKey: ["management"],
  queryFn: async () => {
    const month = todayISO().slice(0, 7);
    const results = await Promise.all([
      supabase.from("rooms").select("*").order("name"),
      supabase.from("reservations").select("*").order("check_in"),
      supabase.from("transactions").select("*").gte("due_date", `${month}-01`).lt("due_date", dateISO(new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 1))),
      supabase.from("orders").select("*").eq("status", "aberta"),
      supabase.from("ingredients").select("*").order("name"),
      supabase.from("cash_registers").select("*").eq("status", "aberto"),
    ]);
    const failure = results.find((r) => r.error);
    if (failure?.error) throw new Error("Não foi possível carregar os dados. Tente novamente.");
    return { rooms: results[0].data ?? [], reservations: results[1].data ?? [], transactions: results[2].data ?? [], orders: results[3].data ?? [], ingredients: results[4].data ?? [], registers: results[5].data ?? [] };
  },
  staleTime: 15_000,
  refetchInterval: 60_000,
});

export function useManagementRealtime() {
  const client = useQueryClient();
  const [connection, setConnection] = useState("Conectando");
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => client.invalidateQueries({ queryKey: managementOptions.queryKey }), 150);
    };
    const channel = supabase.channel(`management-${crypto.randomUUID()}`);
    for (const table of ["rooms", "reservations", "transactions", "orders", "ingredients", "cash_registers"]) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    }
    channel.subscribe((status) => {
      if (disposed) return;
      setConnection(status === "SUBSCRIBED" ? "Ao vivo" : "Reconectando");
      if (status === "SUBSCRIBED") refresh();
    });
    const onFocus = () => client.invalidateQueries({ queryKey: managementOptions.queryKey });
    window.addEventListener("focus", onFocus);
    return () => { disposed = true; clearTimeout(timer); window.removeEventListener("focus", onFocus); void supabase.removeChannel(channel); };
  }, [client]);
  return connection;
}