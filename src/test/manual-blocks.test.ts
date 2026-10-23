import { describe, expect, it } from "vitest";
import type { Tables } from "@/integrations/supabase/types";
import { manualBlockSchema, blockTitle } from "@/lib/manual-blocks";
import { monthlyOccupancy } from "@/lib/occupancy";
import { siteQuote, quoteSchema } from "@/lib/public-api/site-compat";
import type { Snapshot } from "@/lib/public-api/contract";
const room = "11111111-1111-4111-8111-111111111111";
const base = { room_id: room, check_in: "2026-12-10", check_out: "2026-12-12", reason: "uso_proprio" };
describe("Manual unavailability", () => {
  it("accepts the four reasons offered", () => {
    for (const reason of ["uso_proprio", "proprietario", "manutencao", "outros"]) expect(manualBlockSchema.safeParse({ ...base, reason, notes: "Pintura" }).success).toBe(true);
  });
  it("requires the end date after the start date", () => { expect(manualBlockSchema.safeParse({ ...base, check_out: "2026-12-10" }).success).toBe(false); });
  it("requires a description when the reason is Outros", () => { expect(manualBlockSchema.safeParse({ ...base, reason: "outros" }).success).toBe(false); });
  it("names the block after its reason", () => { expect(blockTitle("proprietario")).toBe("Indisponível · Bloqueio de proprietário"); });
  it("shows blocked nights in the month without counting them as guest occupancy", () => {
    const block = { id: "b", room_id: room, check_in: "2026-10-01", check_out: "2026-10-04", status: "bloqueio" } as Tables<"reservations">;
    const report = monthlyOccupancy([{ id: room, name: "Suíte" }] as Tables<"rooms">[], [block], "2026-10");
    expect([report.occupied, report.blocked, report.rows[0]?.cells[0]?.reservation?.id]).toEqual([0, 3, "b"]);
  });
  it("makes the public quote report the blocked dates as unavailable", () => {
    const snapshot: Snapshot = { rooms: [{ id: room, name: "Suíte", capacity: 4, daily_rate: 165, bookable: true, revision: "a".repeat(32), amenities: [], bed_configuration: [], room_position: "", public_description: "", room_type: "suite" }], settings: {}, blocks: [{ room_id: room, check_in: "2026-12-10", check_out: "2026-12-12" }] };
    expect(siteQuote(quoteSchema.parse({ acomodacao_id: room, checkin: "2026-12-11", checkout: "2026-12-13", adultos: 1 }), snapshot, "2026-10-23")!.disponivel).toBe(false);
    expect(siteQuote(quoteSchema.parse({ acomodacao_id: room, checkin: "2026-12-12", checkout: "2026-12-13", adultos: 1 }), snapshot, "2026-10-23")!.disponivel).toBe(true);
  });
});
