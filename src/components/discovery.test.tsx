import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearLocalData, db } from "../data/db";
import { saveDailyLog } from "../data/actions";
import Today from "../pages/Today";
import { setDiscoveriesOn } from "../lib/discoverySetting";
import { OWNER_ID, renderScreen, signInAs } from "../test/harness";
import { putLog, putPeriod, putTracking, setNow } from "../test/seed";

const LINE = "You've logged 10 days since 1 Nov 2026.";
const settle = () => new Promise((r) => setTimeout(r, 80));

beforeEach(async () => {
  signInAs("owner");
  setNow("2026-11-20T20:00:00");
  await putTracking({ pack_start_date: "2026-11-01" });
  for (let d = 1; d <= 10; d++) await putLog(`2026-11-${String(d).padStart(2, "0")}`, { mood: "calm" });
});
afterEach(() => vi.useRealTimers());

describe("From your logs", () => {
  it("appears once she marks her pill, and stays for the day", async () => {
    const first = renderScreen(<Today />);
    const take = await screen.findByText("Mark taken");
    await settle();
    expect(screen.queryByText("From your logs")).toBeNull();
    fireEvent.click(take);
    expect(await screen.findByText(LINE)).toBeInTheDocument();
    first.unmount();
    renderScreen(<Today />);
    expect(await screen.findByText(LINE)).toBeInTheDocument();
  });

  it("counts any daily log or period as checking in, and doesn't repeat itself tomorrow", async () => {
    const first = renderScreen(<Today />);
    await screen.findByText("Mark taken");
    await saveDailyLog(OWNER_ID, "2026-11-20", { symptoms: ["cramps"] });
    expect(await screen.findByText(LINE)).toBeInTheDocument();
    first.unmount();

    setNow("2026-11-21T20:00:00");
    await putPeriod("p", "2026-11-21");
    renderScreen(<Today />);
    await screen.findByText("Mark taken");
    await settle();
    expect(screen.queryByText("From your logs")).toBeNull();
  });

  it("goes away if a correction makes it untrue", async () => {
    renderScreen(<Today />);
    fireEvent.click(await screen.findByText("Mark taken"));
    await screen.findByText(LINE);
    await saveDailyLog(OWNER_ID, "2026-11-05", { mood: null });
    await waitFor(() => expect(screen.queryByText("From your logs")).toBeNull());
  });

  it("can be switched off, and is wiped on sign-out", async () => {
    setDiscoveriesOn(OWNER_ID, false);
    const off = renderScreen(<Today />);
    fireEvent.click(await screen.findByText("Mark taken"));
    await screen.findByText(/^Taken/);
    await settle();
    expect(screen.queryByText("From your logs")).toBeNull();
    expect(await db.meta.count()).toBe(0);
    off.unmount();

    setDiscoveriesOn(OWNER_ID, true);
    renderScreen(<Today />);
    await screen.findByText(LINE);
    await waitFor(async () => expect(await db.meta.count()).toBe(1));
    await clearLocalData();
    expect(await db.meta.count()).toBe(0);
  });
});
