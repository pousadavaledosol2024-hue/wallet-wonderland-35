import { describe, expect, it } from "vitest";
import { dayOverview, monthWeeks, shiftMonth, stayOn } from "@/lib/calendar-month";

const rooms = [{ id: "a" }, { id: "b" }];
const newYear = { id: "r1", room_id: "a", check_in: "2026-12-31", check_out: "2027-01-02" };

describe("monthly calendar", () => {
  it("occupies 31/12 and 01/01 for a 31/12 → 02/01 stay, freeing the check-out day", () => {
    expect(stayOn([newYear], "a", "2026-12-31")?.id).toBe("r1");
    expect(stayOn([newYear], "a", "2027-01-01")?.id).toBe("r1");
    expect(stayOn([newYear], "a", "2027-01-02")).toBeUndefined();
  });
  it("counts occupied, departing and free rooms per day", () => {
    expect(dayOverview(rooms, [newYear], "2027-01-01")).toMatchObject({ free: 1, departures: [] });
    const departure = dayOverview(rooms, [newYear], "2027-01-02");
    expect(departure.free).toBe(2);
    expect(departure.departures.map((d) => d.reservation.id)).toEqual(["r1"]);
  });
  it("lays December 2026 out from Tuesday with Sunday-first weeks", () => {
    const weeks = monthWeeks("2026-12");
    expect(weeks[0]).toEqual([null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });
  it("moves across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });
});
