import { describe, expect, it } from "vitest";
import { isChristmasTime, seasonalOn, seasonGreeting, setSeasonalOn } from "./season";

describe("season", () => {
  it("runs from 15 December to 1 January", () => {
    const on = ["2026-12-15", "2026-12-25", "2026-12-31", "2027-01-01", "2027-12-20"];
    const off = ["2026-12-14", "2027-01-02", "2027-06-15", "2027-10-01"];
    expect(on.filter(isChristmasTime)).toEqual(on);
    expect(off.filter(isChristmasTime)).toEqual([]);
  });

  it("greets on Christmas Day only", () => {
    expect(seasonGreeting("2026-12-25")).toBe("Merry Christmas");
    expect(seasonGreeting("2026-12-24")).toBeNull();
  });

  it("is on until switched off, for that person", () => {
    expect(seasonalOn("a")).toBe(true);
    setSeasonalOn("a", false);
    expect([seasonalOn("a"), seasonalOn("b")]).toEqual([false, true]);
    setSeasonalOn("a", true);
    expect(seasonalOn("a")).toBe(true);
  });
});
