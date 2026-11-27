import { describe, expect, it } from "vitest";
import { parseCalendar } from "@/lib/ical";
const cal = (body: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:test\r\n${body}END:VCALENDAR\r\n`;
const ev = (uid: string, extra: string) => `BEGIN:VEVENT\r\nUID:${uid}\r\n${extra}END:VEVENT\r\n`;
describe("iCal import rules", () => {
  it("imports December all-day reservations with their literal dates", () => {
    expect(parseCalendar(cal(ev("dez", "DTSTART;VALUE=DATE:20261220\r\nDTEND;VALUE=DATE:20261227\r\n")))).toEqual([{ uid: "dez", start: "2026-12-20", end: "2026-12-27", kind: "block", summary: "" }]);
  });
  it("reads UTC times as America/Sao_Paulo days", () => {
    // 02:00Z on the 20th is still the 19th in São Paulo
    expect(parseCalendar(cal(ev("utc", "DTSTART:20261220T020000Z\r\nDTEND:20261222T150000Z\r\n")))).toEqual([{ uid: "utc", start: "2026-12-19", end: "2026-12-22", kind: "block", summary: "" }]);
  });
  it("skips one bad event instead of failing the whole calendar", () => {
    const r = parseCalendar(cal(ev("bad", "DTSTART;VALUE=DATE:20261201\r\nRRULE:FREQ=DAILY\r\n") + ev("ok", "DTSTART;VALUE=DATE:20261205\r\nDTEND;VALUE=DATE:20261206\r\n") + ev("x", "STATUS:CANCELLED\r\nDTSTART;VALUE=DATE:20261210\r\nDTEND;VALUE=DATE:20261211\r\n")));
    expect(r.map((e) => e.uid)).toEqual(["ok"]);
  });
});
import { inspectCalendar } from "@/lib/ical";
describe("iCal diagnostics", () => {
  const body = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:test\r\nBEGIN:VEVENT\r\nUID:ny\r\nDTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270102\r\nSUMMARY:CLOSED - Not available\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:may\r\nDTSTART;VALUE=DATE:20280501\r\nDTEND;VALUE=DATE:20280502\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:gone\r\nSTATUS:CANCELLED\r\nDTSTART;VALUE=DATE:20261217\r\nDTEND;VALUE=DATE:20261218\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  it("lists only window events with raw lines and the imported dates", () => {
    const r = inspectCalendar(body, "2026-12-01", "2027-02-01");
    expect(r.total).toBe(3);
    expect(r.events.map((e) => [e.uid, e.start, e.end, e.skipped])).toEqual([["gone", "2026-12-17", "2026-12-18", "Cancelado no canal"], ["ny", "2026-12-31", "2027-01-02", null]]);
    expect(r.events[1]?.rawStart).toBe("DTSTART;VALUE=DATE:20261231");
  });
});
