import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import {
  hasContent,
  type DailyLogRow,
  type PeriodRow,
  type TrackingRow,
} from "../data/db";
import { symptomLabel } from "./dailyLog";
import { packDay } from "./pill";
import { cycleBasis, symptomPatterns } from "./stats";

// "From your logs": one small true thing about herself, after she checks in.
// Only ever states what she logged. No advice, nothing about missed pills or
// days, and nothing about weight or sex. Every line needs enough data first.

export interface Discovery {
  id: string; // the kind of line, e.g. "pattern:cramps"
  text: string;
}

const RECENT = 6; // cycles looked back at
const MIN_CYCLES = 3;
const MIN_LOGGED = 7; // logged days needed on each side of a comparison
const MILESTONES = [10, 25, 50];

const days = (a: string, b: string) =>
  differenceInCalendarDays(parseISO(b), parseISO(a));
const plus = (date: string, n: number) =>
  format(addDays(parseISO(date), n), "yyyy-MM-dd");
const span = (min: number, max: number) =>
  min === max ? `${min}` : `${min} to ${max}`;

/** "10 days logged", "50 days logged", then every 100. */
function milestone(logs: DailyLogRow[]): Discovery[] {
  const n = logs.length;
  const reached =
    n >= 100
      ? Math.floor(n / 100) * 100
      : MILESTONES.filter((m) => m <= n).at(-1);
  if (!reached) return [];
  const since = format(parseISO(logs[0].date), "d MMM yyyy");
  return [
    { id: "milestone", text: `You've logged ${reached} days since ${since}.` },
  ];
}

/** The last two finished packs (pill) or cycles (natural), as [start, end]. */
function lastTwo(
  tracking: TrackingRow | null,
  starts: string[],
  today: string,
): { word: string; last: [string, string]; before: [string, string] } | null {
  if (tracking?.mode === "pill") {
    if (!tracking.pack_start_date) return null;
    const cfg = {
      packStart: tracking.pack_start_date,
      activeDays: tracking.active_days,
      breakDays: tracking.break_days,
    };
    const info = packDay(cfg, parseISO(today));
    if (info.packNumber < 2) return null;
    const now = format(info.packStart, "yyyy-MM-dd");
    const len = cfg.activeDays + cfg.breakDays;
    return {
      word: "pack",
      last: [plus(now, -len), plus(now, -1)],
      before: [plus(now, -2 * len), plus(now, -len - 1)],
    };
  }
  const [a, b, c] = starts.slice(-3);
  if (!c || [days(a, b), days(b, c)].some((n) => n < 15 || n > 60)) return null;
  return { word: "cycle", last: [b, plus(c, -1)], before: [a, plus(b, -1)] };
}

/**
 * Last pack against the one before. Always "x of y logged days", so logging
 * more often one month doesn't look like a change in how she felt.
 */
function comparisons(
  tracking: TrackingRow | null,
  starts: string[],
  logs: DailyLogRow[],
  today: string,
): Discovery[] {
  const two = lastTwo(tracking, starts, today);
  if (!two) return [];
  const count = (
    [from, to]: [string, string],
    among: (l: DailyLogRow) => boolean,
    is: (l: DailyLogRow) => boolean,
  ) => {
    const all = logs.filter((l) => l.date >= from && l.date <= to && among(l));
    return { hits: all.filter(is).length, of: all.length };
  };
  const out: Discovery[] = [];
  const compare = (
    id: string,
    label: string,
    among: (l: DailyLogRow) => boolean,
    is: (l: DailyLogRow) => boolean,
    onlyUp: boolean,
  ) => {
    const x = count(two.last, among, is);
    const y = count(two.before, among, is);
    if (x.of < MIN_LOGGED || y.of < MIN_LOGGED) return;
    const change = x.hits / x.of - y.hits / y.of;
    if (onlyUp ? change < 0.2 : Math.abs(change) < 0.2) return;
    out.push({
      id,
      text: `${label} on ${x.hits} of ${x.of} logged days last ${two.word}, ${y.hits} of ${y.of} the ${two.word} before.`,
    });
  };
  const good = (l: DailyLogRow) => l.mood === "happy" || l.mood === "calm";
  // A worse month for mood isn't something to announce; Stats still shows it.
  compare("mood", "Happy or calm", (l) => l.mood !== null, good, true);
  compare("acne", "Acne", () => true, (l) => l.symptoms.includes("acne"), false);
  return out;
}

/** "You logged cramps on day 1 or 2 in 5 of your last 6 cycles." */
function patterns(
  periods: PeriodRow[],
  logs: DailyLogRow[],
  today: string,
): Discovery[] {
  if (!logs.length) return [];
  // Low energy has a rhythm too, so treat it like a symptom.
  const marked = logs.map((l) => ({
    date: l.date,
    symptoms: l.energy === 1 ? [...l.symptoms, "low_energy"] : l.symptoms,
  }));
  const starts = periods.map((p) => p.start_date);
  const out: Discovery[] = [];
  for (const { symptom, from, to } of symptomPatterns(periods, marked)) {
    if (from === null || to === null || to - from > 4) continue;
    const dates = marked
      .filter((l) => l.symptoms.includes(symptom))
      .map((l) => l.date);
    const cycles = starts
      .map((s, i) => {
        const next = starts[i + 1];
        const a = plus(s, from - 1);
        const b = plus(s, to - 1);
        return {
          b,
          hit: dates.some((d) => d >= a && d <= b && (!next || d < next)),
        };
      })
      // Leave out cycles from before she kept logs, and days still to come.
      .filter((c) => c.b >= logs[0].date && (c.hit || c.b < today))
      .slice(-RECENT);
    const hits = cycles.filter((c) => c.hit).length;
    if (hits < MIN_CYCLES || hits / cycles.length < 0.6) continue;
    const name =
      symptom === "low_energy" ? "low energy" : symptomLabel(symptom).toLowerCase();
    const when =
      from === to
        ? `day ${from}`
        : to === from + 1
          ? `day ${from} or ${to}`
          : `days ${from} to ${to}`;
    const often =
      hits === cycles.length
        ? `all of your last ${hits} cycles`
        : `${hits} of your last ${cycles.length} cycles`;
    out.push({
      id: `pattern:${symptom}`,
      text: `You logged ${name} on ${when} in ${often}.`,
    });
  }
  return out;
}

/** How far apart her bleeds come and how long they last, when that's steady. */
function rhythm(periods: PeriodRow[]): Discovery[] {
  const out: Discovery[] = [];
  const gaps: number[] = [];
  for (let i = periods.length - 1; i > 0 && gaps.length < RECENT; i--) {
    const n = days(periods[i - 1].start_date, periods[i].start_date);
    if (n < 15 || n > 60) break; // a gap in her logging: don't count past it
    gaps.push(n);
  }
  const steady = (xs: number[], within: number) =>
    xs.length >= MIN_CYCLES && Math.max(...xs) - Math.min(...xs) <= within;
  if (steady(gaps, 7))
    out.push({
      id: "gap",
      text: `Your last ${gaps.length + 1} bleeds started ${span(Math.min(...gaps), Math.max(...gaps))} days apart.`,
    });

  const lengths = periods
    .filter((p) => p.end_date)
    .slice(-RECENT)
    .map((p) => days(p.start_date, p.end_date!) + 1);
  if (steady(lengths, 2))
    out.push({
      id: "length",
      text: `Your last ${lengths.length} finished bleeds each lasted ${span(Math.min(...lengths), Math.max(...lengths))} days.`,
    });
  return out;
}

/** Everything her logs can say today, most interesting first. */
export function discoveries(
  tracking: TrackingRow | null,
  periods: PeriodRow[],
  allLogs: DailyLogRow[],
  today: string,
): Discovery[] {
  const logs = allLogs.filter((l) => l.date <= today && hasContent(l));
  const past = periods.filter((p) => p.start_date <= today);
  const { relevant } = cycleBasis(tracking, past);
  return [
    ...milestone(logs),
    ...comparisons(tracking, relevant.map((p) => p.start_date), logs, today),
    ...patterns(relevant, logs, today),
    ...rhythm(relevant),
  ];
}

// ── Which one to show ──

const REST_DAYS = 14; // the same kind of line waits this long, even if it changed

export interface DiscoveryMemory {
  today: { date: string; id: string } | null;
  seen: Record<string, { text: string; date: string }>;
}
export const NO_MEMORY: DiscoveryMemory = { today: null, seen: {} };

/**
 * One line a day, and it stays put for that day. A line she has read comes
 * back only once it says something different. Returns `memory` itself when
 * there's nothing new to show.
 */
export function pickDiscovery(
  list: Discovery[],
  memory: DiscoveryMemory,
  today: string,
): DiscoveryMemory {
  if (memory.today?.date === today) return memory;
  const next = list.find((d) => {
    const seen = memory.seen[d.id];
    return !seen || (seen.text !== d.text && days(seen.date, today) >= REST_DAYS);
  });
  if (!next) return memory;
  return {
    today: { date: today, id: next.id },
    seen: { ...memory.seen, [next.id]: { text: next.text, date: today } },
  };
}
