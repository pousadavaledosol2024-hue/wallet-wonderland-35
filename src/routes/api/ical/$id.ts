import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

/** Public room calendar for channels (/api/ical/<room-id>.ics): every local reservation and imported block, dates only. */
export const Route = createFileRoute("/api/ical/$id")({ server: { handlers: {
  GET: async ({ params }) => {
    const id = params.id.replace(/\.ics$/i, "");
    if (!z.string().uuid().safeParse(id).success) return new Response("Não encontrado", { status: 404 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: room, error: roomError } = await supabaseAdmin.from("rooms").select("id").eq("id", id).maybeSingle();
    if (roomError) return new Response("Indisponível", { status: 503 });
    if (!room) return new Response("Não encontrado", { status: 404 });
    const { data, error } = await supabaseAdmin.from("availability_blocks").select("id,check_in,check_out").eq("room_id", room.id).order("check_in");
    if (error) return new Response("Indisponível", { status: 503 });
    const { exportCalendar } = await import("@/lib/ical");
    return new Response(exportCalendar(data ?? []), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `inline; filename=acomodacao-${room.id}.ics`, "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0", Pragma: "no-cache", Expires: "0", "CDN-Cache-Control": "no-store" } });
  },
} } });
