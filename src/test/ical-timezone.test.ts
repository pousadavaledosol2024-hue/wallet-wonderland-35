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
