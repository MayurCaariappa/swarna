import { addDays, format, parseISO } from "date-fns";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_TRACKING,
  EMPTY_DAILY_LOG,
  type DailyLogRow,
  type PeriodRow,
  type TrackingRow,
} from "../data/db";
import { discoveries, NO_MEMORY, pickDiscovery } from "./discovery";

const meta = { owner_id: "o", updated_at: "", dirty: 0 as const, deleted: false };
const plus = (d: string, n: number) => format(addDays(parseISO(d), n), "yyyy-MM-dd");
const log = (date: string, f: Partial<DailyLogRow> = {}): DailyLogRow => ({
  ...EMPTY_DAILY_LOG, ...meta, date, notes: "x", ...f,
});
const period = (start_date: string, length: number | null = 4): PeriodRow => ({
  ...meta, id: start_date, start_date, end_date: length ? plus(start_date, length - 1) : null,
});
const track = (f: Partial<TrackingRow> = {}): TrackingRow => ({
  ...DEFAULT_TRACKING, owner_id: "o", updated_at: "", dirty: 0, ...f,
});
const natural = track({ mode: "natural" });
const every = (from: string, n: number, f: (i: number) => Partial<DailyLogRow> = () => ({})) =>
  Array.from({ length: n }, (_, i) => log(plus(from, i), f(i)));
const text = (id: string, ...a: Parameters<typeof discoveries>) =>
  discoveries(...a).find((d) => d.id === id)?.text;

const STARTS = ["2026-06-01", "2026-06-29", "2026-07-28", "2026-08-24"]; // 28, 29, 27 apart
const FOUR = STARTS.map((s) => period(s));

describe("discoveries", () => {
  it("says nothing without enough logs", () => {
    expect(discoveries(null, [], [], "2026-09-01")).toEqual([]);
    expect(discoveries(natural, FOUR.slice(0, 2), every("2026-06-01", 9), "2026-07-10")).toEqual([]);
  });

  it("counts logged days, skipping empty and future logs", () => {
    const logs = every("2026-06-01", 10);
    expect(text("milestone", null, [], logs, "2026-06-10")).toBe("You've logged 10 days since 1 Jun 2026.");
    expect(text("milestone", null, [], logs, "2026-06-09")).toBeUndefined();
    logs[3] = log(logs[3].date, { notes: null });
    expect(text("milestone", null, [], logs, "2026-06-10")).toBeUndefined();
    expect(text("milestone", null, [], every("2026-01-01", 250), "2026-12-01")).toContain("200 days");
  });

  it("finds when a symptom usually comes", () => {
    const logs = STARTS.flatMap((s, i) => [
      log(s, { symptoms: i === 3 ? [] : ["cramps"] }),
      log(plus(s, 1), { symptoms: i === 3 ? [] : ["cramps"] }),
    ]);
    expect(text("pattern:cramps", natural, FOUR, logs, "2026-09-01")).toBe(
      "You logged cramps on day 1 or 2 in 3 of your last 4 cycles.",
    );
    // Day 1 of the newest cycle isn't over yet, so it isn't counted against her.
    expect(text("pattern:cramps", natural, FOUR, logs, "2026-08-24")).toBe(
      "You logged cramps on day 1 or 2 in all of your last 3 cycles.",
    );
  });

  it("finds low energy, and leaves out cycles from before she kept logs", () => {
    const logs = STARTS.slice(1).map((s) => log(plus(s, 1), { energy: 1 }));
    expect(text("pattern:low_energy", natural, FOUR, logs, "2026-09-01")).toBe(
      "You logged low energy on day 2 in all of your last 3 cycles.",
    );
  });

  it("stays quiet about a symptom that comes at any time", () => {
    const logs = STARTS.map((s, i) => log(plus(s, i * 6), { symptoms: ["headache"] }));
    expect(text("pattern:headache", natural, FOUR, logs, "2026-09-20")).toBeUndefined();
  });

  it("describes steady bleeds, and not unsteady ones", () => {
    expect(text("gap", natural, FOUR, [], "2026-09-01")).toBe("Your last 4 bleeds started 27 to 29 days apart.");
    expect(text("length", natural, FOUR, [], "2026-09-01")).toBe("Your last 4 finished bleeds each lasted 4 days.");
    const uneven = [period("2026-05-01", 2), period("2026-05-25", 7), period("2026-07-01", 4), period("2026-07-30", null)];
    expect(discoveries(natural, uneven, [], "2026-08-01")).toEqual([]);
  });

  it("doesn't count across a gap in her logging", () => {
    const gap = [period("2026-01-01"), ...FOUR];
    expect(text("gap", natural, gap, [], "2026-09-01")).toContain("last 4 bleeds");
  });

  it("ignores breakthrough bleeding on the pill", () => {
    const pill = track({ pack_start_date: "2026-05-11" }); // breaks from 1 Jun, 29 Jun, 27 Jul, 24 Aug
    const withSpotting = [...FOUR.slice(0, 2), period("2026-07-10"), ...FOUR.slice(2)];
    expect(text("gap", pill, withSpotting, [], "2026-09-01")).toBe("Your last 4 bleeds started 27 to 29 days apart.");
  });

  describe("comparing packs", () => {
    const pill = track({ pack_start_date: "2026-06-01" }); // packs 1 Jun, 29 Jun, 27 Jul
    const moods = (a: number, b: number) => [
      ...every("2026-06-01", 10, (i) => ({ mood: i < a ? "calm" : "low" })),
      ...every("2026-06-29", 8, (i) => ({ mood: i < b ? "happy" : "sad" })),
    ];
    it("compares the last two finished packs, by logged days", () => {
      expect(text("mood", pill, [], moods(3, 6), "2026-07-27")).toBe(
        "Happy or calm on 6 of 8 logged days last pack, 3 of 10 the pack before.",
      );
      expect(text("mood", pill, [], moods(3, 6), "2026-07-26")).toBeUndefined(); // not finished yet
      expect(text("mood", track(), [], moods(3, 6), "2026-07-27")).toBeUndefined(); // no pack set up
    });
    it("doesn't announce a harder month or a small change", () => {
      expect(text("mood", pill, [], moods(9, 2), "2026-07-27")).toBeUndefined();
      expect(text("mood", pill, [], moods(5, 5), "2026-07-27")).toBeUndefined();
    });
    it("shows acne both ways, and compares cycles in natural mode", () => {
      const logs = [
        ...every("2026-06-29", 8, (i) => ({ symptoms: i < 1 ? ["acne"] : [] })),
        ...every("2026-07-28", 8, (i) => ({ symptoms: i < 6 ? ["acne"] : [] })),
      ];
      expect(text("acne", natural, FOUR, logs, "2026-09-01")).toBe(
        "Acne on 6 of 8 logged days last cycle, 1 of 8 the cycle before.",
      );
      const broken = [period("2026-01-01"), ...FOUR.slice(2)];
      expect(text("acne", natural, broken, logs, "2026-09-01")).toBeUndefined();
    });
  });

  it("never mentions weight, sex, notes or missed pills", () => {
    const logs = STARTS.flatMap((s) =>
      every(s, 10, () => ({ weight_kg: 60, sex: "unprotected", notes: "secret", symptoms: ["cramps"], energy: 1, mood: "calm" })),
    );
    const all = discoveries(track({ pack_start_date: "2026-05-11" }), FOUR, logs, "2026-09-10").map((d) => d.text).join(" ");
    expect(all).not.toBe("");
    expect(all).not.toMatch(/weight|kg|sex|secret|miss|pill/i);
  });
});

describe("pickDiscovery", () => {
  const a = { id: "a", text: "A1" };
  const b = { id: "b", text: "B1" };
  it("shows one a day, then moves on, then goes quiet", () => {
    const d1 = pickDiscovery([a, b], NO_MEMORY, "2026-06-01");
    expect(d1.today).toEqual({ date: "2026-06-01", id: "a" });
    expect(pickDiscovery([b, a], d1, "2026-06-01")).toBe(d1);
    const d2 = pickDiscovery([a, b], d1, "2026-06-02");
    expect(d2.today!.id).toBe("b");
    expect(pickDiscovery([a, b], d2, "2026-08-01")).toBe(d2);
  });
  it("brings a line back only when it has changed, after two weeks", () => {
    const d1 = pickDiscovery([a], NO_MEMORY, "2026-06-01");
    const changed = [{ id: "a", text: "A2" }];
    expect(pickDiscovery(changed, d1, "2026-06-14")).toBe(d1);
    expect(pickDiscovery(changed, d1, "2026-06-15").seen.a.text).toBe("A2");
  });
});
