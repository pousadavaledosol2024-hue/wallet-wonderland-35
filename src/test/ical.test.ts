import { describe, expect, it } from "vitest";
import { parseCalendar, exportCalendar, allowedFeedUrl } from "@/lib/ical";
describe("iCal availability", () => {
  it("round-trips exclusive checkout dates without guest information", () => {
    const text = exportCalendar([{ id: "safe-id", check_in: "2026-11-01", check_out: "2026-11-04" }]);
    expect(parseCalendar(text)).toEqual([{ uid: "safe-id@valedosol", start: "2026-11-01", end: "2026-11-04", kind: "block", summary: "Indisponível" }]);
    expect(text).toContain("SUMMARY:Indisponível");
  });
  it("rejects private addresses and deceptive provider hosts", () => {
    for (const url of ["http://airbnb.com/test", "https://127.0.0.1/test", "https://airbnb.com.evil.example/test", "https://user:password@airbnb.com/test"]) expect(() => allowedFeedUrl(url)).toThrow();
    expect(allowedFeedUrl("https://www.airbnb.com/calendar/ical/test.ics")).toContain("airbnb.com");
  });
  it("rejects malformed calendars rather than releasing existing blocks", () => { expect(() => parseCalendar("invalid")).toThrow(); });
  it("accepts the HTTPS calendars of the main channels", () => {
    for (const url of ["https://www.tripadvisor.com.br/ical/1.ics", "https://www.vrbo.com/icalendar/1.ics", "https://admin.booking.com/hotel/hoteladmin/ical.html?t=1", "https://calendar.google.com/calendar/ical/x/basic.ics"]) expect(allowedFeedUrl(url)).toBe(url);
  });
  it("still refuses unknown hosts and plain HTTP for channel calendars", () => {
    for (const url of ["https://example.com/cal.ics", "http://www.tripadvisor.com/ical/1.ics", "https://tripadvisor.com.evil.example/1.ics"]) expect(() => allowedFeedUrl(url)).toThrow();
  });
});
