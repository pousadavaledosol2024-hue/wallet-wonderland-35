import { describe, expect, it } from "vitest";
import { ageGroup, guestAge } from "@/lib/reservation-guests";

const ref = new Date(2026, 10, 13); // 13 Nov 2026

describe("guestAge", () => {
  it("returns null without birth date", () => {
    expect(guestAge(null, ref)).toBeNull();
    expect(guestAge(undefined, ref)).toBeNull();
    expect(guestAge("", ref)).toBeNull();
  });
  it("computes full years and respects the birthday in the year", () => {
    expect(guestAge("1990-11-13", ref)).toBe(36);
    expect(guestAge("1990-11-14", ref)).toBe(35);
    expect(guestAge("1990-01-01", ref)).toBe(36);
  });
  it("rejects future or malformed dates", () => {
    expect(guestAge("2030-01-01", ref)).toBeNull();
    expect(guestAge("abc", ref)).toBeNull();
  });
});

describe("ageGroup", () => {
  it("classifies minors as Criança and adults as Adulto", () => {
    expect(ageGroup(0)).toBe("Criança");
    expect(ageGroup(17)).toBe("Criança");
    expect(ageGroup(18)).toBe("Adulto");
    expect(ageGroup(60)).toBe("Adulto");
    expect(ageGroup(null)).toBeNull();
  });
});
