import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setSeasonalOn } from "../../lib/season";
import Calendar from "../../pages/Calendar";
import Stats from "../../pages/Stats";
import Today from "../../pages/Today";
import PartnerHome from "../../pages/partner/PartnerHome";
import { PartnerDataProvider } from "../../partner/PartnerData";
import { fake } from "../../test/fakeSupabase";
import { OWNER_ID, renderScreen, signInAs } from "../../test/harness";
import { putTracking, setNow } from "../../test/seed";
import Snow from "./Snow";

const PACK = { mode: "pill", pack_start_date: "2026-12-07", active_days: 21, break_days: 7, natural_since: null } as const;
const count = (c: HTMLElement) => ({
  snow: c.querySelectorAll(".snow").length,
  tree: c.querySelectorAll(".tree").length,
  hat: c.querySelectorAll(".santa-hat").length,
});
const NONE = { snow: 0, tree: 0, hat: 0 };
const FULL = { snow: 4, tree: 1, hat: 1 }; // the page, the lilac card, two tiles

beforeEach(async () => {
  signInAs("owner");
  setNow("2026-12-22T19:00:00");
  await putTracking(PACK);
});
afterEach(() => vi.useRealTimers());

describe("Christmas on her Today screen", () => {
  it("dresses it up and leaves the words alone", async () => {
    const { container } = renderScreen(<Today />);
    expect(await screen.findByText("Pill 16")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Evening, Sonal" })).toBeInTheDocument();
    expect(container.querySelector("a.avatar")).toHaveTextContent(/^S$/);
    expect(count(container)).toEqual(FULL);
  });

  it("says Merry Christmas on the day", async () => {
    setNow("2026-12-25T10:00:00");
    renderScreen(<Today />);
    expect(await screen.findByRole("heading", { name: "Merry Christmas" })).toBeInTheDocument();
  });

  it("is gone on 2 January, and when switched off", async () => {
    setNow("2027-01-02T10:00:00");
    const after = renderScreen(<Today />);
    await screen.findByText(/^Break|^Pill/, { selector: ".big-num" });
    expect(count(after.container)).toEqual(NONE);
    after.unmount();

    setNow("2026-12-25T10:00:00");
    setSeasonalOn(OWNER_ID, false);
    const off = renderScreen(<Today />);
    await screen.findByText("Pill 19");
    expect(count(off.container)).toEqual(NONE);
    expect(screen.getByRole("heading", { name: "Morning, Sonal" })).toBeInTheDocument();
  });

  it("stays off the other tabs", async () => {
    for (const page of [<Calendar key="c" />, <Stats key="s" />]) {
      const { container, unmount } = renderScreen(page);
      await screen.findAllByRole("heading");
      expect(count(container)).toEqual(NONE);
      unmount();
    }
  });
});

it("dresses up the partner's home too", async () => {
  signInAs("partner");
  fake.tables.sharing_settings = { share_periods: true, share_pill_status: true };
  fake.tables.tracking_settings = PACK;
  fake.tables.periods = [];
  fake.tables.pill_logs = [];
  fake.tables.shared_daily_logs = [];
  const { container } = renderScreen(
    <PartnerDataProvider>
      <PartnerHome />
    </PartnerDataProvider>,
    "/partner",
  );
  expect(await screen.findByText("Pill 16")).toBeInTheDocument();
  expect(count(container)).toEqual(FULL);
});

describe("Snow", () => {
  const clearRect = vi.fn();
  const realMatchMedia = window.matchMedia;
  beforeEach(() => {
    clearRect.mockClear();
    vi.useFakeTimers();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      clearRect,
      fillRect: vi.fn(),
    } as unknown as RenderingContext);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.matchMedia = realMatchMedia;
  });
  const drawsIn = (ms: number) => {
    const before = clearRect.mock.calls.length;
    act(() => void vi.advanceTimersByTime(ms));
    return clearRect.mock.calls.length - before;
  };

  it("falls, and stops when it leaves the screen", () => {
    const { unmount } = render(<Snow flakes={5} />);
    expect(drawsIn(1000)).toBe(10);
    unmount();
    expect(drawsIn(1000)).toBe(0);
  });

  it("draws lying snow once", () => {
    render(<Snow cap={3} />);
    expect(clearRect).toHaveBeenCalledTimes(1);
    expect(drawsIn(1000)).toBe(0);
  });

  it("stays still with reduce motion on", () => {
    window.matchMedia = ((q: string) => ({
      matches: q.includes("reduced-motion"),
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia;
    render(<Snow flakes={5} />);
    expect(clearRect).toHaveBeenCalledTimes(1);
    expect(drawsIn(1000)).toBe(0);
  });
});
