import { describe, expect, it } from "vitest";
import { classifyIcalEvent, parseCalendar } from "@/lib/ical";
import { pendingArrivals, isChannelBlock } from "@/lib/management";
import { selectChannelBlocks } from "@/lib/channel-blocks";
const cal = (body: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:test\r\n${body}END:VCALENDAR\r\n`;
const ev = (uid: string, summary: string) => `BEGIN:VEVENT\r\nUID:${uid}\r\nSUMMARY:${summary}\r\nDTSTART;VALUE=DATE:20280423\r\nDTEND;VALUE=DATE:20280424\r\nEND:VEVENT\r\n`;
const block = (over: Record<string, unknown> = {}) => ({ id: "b", import_feed_id: "booking", check_in: "2028-04-23", check_out: "2028-04-24", guest_id: null, company_id: null, total_amount: 0, paid_amount: 0, payment_method: null, ota_locator: null, precheckin_completed_at: null, ...over });

describe("channel calendar blocks", () => {
  it("treats Booking.com and Airbnb availability closures as calendar blocks", () => {
    expect(["CLOSED - Not available", "Airbnb (Not available)", "Indisponível - TripLar", "Manutenção", ""].map(classifyIcalEvent)).toEqual(["block", "block", "block", "block", "block"]);
  });
  it("only an event the channel labels as a booking becomes a reservation", () => {
    expect(parseCalendar(cal(ev("a", "Reserved") + ev("b", "CLOSED - Not available"))).map((e) => e.kind)).toEqual(["reservation", "block"]);
  });
  it("never lists channel or manual blocks in Pré-reservas e chegadas", () => {
    const rows = [{ status: "bloqueio", check_out: "2028-04-24", import_feed_id: "booking" }, { status: "bloqueio", check_out: "2028-04-24", import_feed_id: null }, { status: "pre_reserva", check_out: "2028-04-24", import_feed_id: null }, { status: "confirmada", check_out: "2028-04-24", import_feed_id: "airbnb" }];
    expect(pendingArrivals(rows, "2026-11-25").map((r) => r.status)).toEqual(["pre_reserva", "confirmada"]);
    expect(rows.map(isChannelBlock)).toEqual([true, false, false, false]);
  });
  it("bulk cleanup keeps blocks carrying guest, payment or FNRH data", () => {
    const rows = [block({ id: "free" }), block({ id: "guest", guest_id: "g" }), block({ id: "paid", paid_amount: 100 }), block({ id: "fnrh", precheckin_completed_at: "2026-11-25" }), block({ id: "locator", ota_locator: "BK1" })];
    expect(selectChannelBlocks(rows, ["booking"]).map((b) => b.id)).toEqual(["free"]);
  });
  it("bulk cleanup is limited to the chosen calendars and start date", () => {
    const rows = [block({ id: "near", check_in: "2026-12-01", check_out: "2026-12-02" }), block({ id: "far" }), block({ id: "airbnb", import_feed_id: "airbnb" })];
    expect(selectChannelBlocks(rows, ["booking"], "2027-01-01").map((b) => b.id)).toEqual(["far"]);
  });
});
