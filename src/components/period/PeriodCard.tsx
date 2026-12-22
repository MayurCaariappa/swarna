import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { useState } from "react";
import {
  deletePeriod,
  endPeriod,
  restorePeriod,
  startPeriod,
  stillBleeding,
} from "../../data/actions";
import { TileSnow } from "../season/Decorations";
import { useConfirm } from "../ui/Confirm";
import { PixelIcon } from "../ui/PixelIcon";
import { useToast } from "../ui/Toast";
import type { PeriodRow } from "../../data/db";
import {
  MAX_OPEN_BLEED,
  periodEnd,
  periodOn,
  unconfirmedPeriod,
  usualBleed,
} from "../../lib/cycle";
import PeriodEditor from "./PeriodEditor";

/** Today tile: one tap "Started today" / "Ended today", plus date editing. */
export default function PeriodCard({
  ownerId,
  periods,
  today,
}: {
  ownerId: string;
  periods: PeriodRow[];
  today: string;
}) {
  const [editing, setEditing] = useState<PeriodRow | "new" | null>(null);
  // Closing an open period from the "still going?" card: the end to suggest.
  const [closeAt, setCloseAt] = useState<string | undefined>();
  const toast = useToast();
  const confirm = useConfirm();

  async function started() {
    // One stray tap shouldn't log a period: ask first.
    const ok = await confirm({
      title: "Log a period starting today?",
      message: `${format(parseISO(today), "EEEE d MMMM")}. Tap “It ended” when it's over. For an earlier day, use “Another day”.`,
      action: "Log it",
    });
    if (!ok) return;
    const row = await startPeriod(ownerId, today);
    toast("Period started today · saved", () =>
      deletePeriod({ ...row, updated_at: "", dirty: 1 }),
    );
  }
  async function ended(p: PeriodRow) {
    const before = { ...p };
    await endPeriod(p, today);
    toast("Period ended today · saved", () => restorePeriod(before));
  }

  const current = periodOn(periods, today, today);
  const ongoing =
    current && (current.end_date === null || current.end_date >= today)
      ? current
      : undefined;
  // A period with no end that has run past her usual length: ask about it
  // rather than keep counting days she never logged.
  const check = unconfirmedPeriod(periods, today);
  const checkAge = check
    ? differenceInCalendarDays(parseISO(today), parseISO(check.start_date))
    : 0;

  async function stillGoing(p: PeriodRow) {
    await stillBleeding(p);
    toast("Still bleeding · saved");
  }
  async function notAPeriod(p: PeriodRow) {
    const before = { ...p };
    await deletePeriod(p);
    toast("Period removed", () => restorePeriod(before));
  }
  function closeOn(p: PeriodRow) {
    setCloseAt(periodEnd(p, today, usualBleed(periods)));
    setEditing(p);
  }
  function doneEditing() {
    setEditing(null);
    setCloseAt(undefined);
  }
  const day = ongoing
    ? differenceInCalendarDays(parseISO(today), parseISO(ongoing.start_date)) +
      1
    : 0;

  if (editing) {
    return (
      <section className="card stack span-2">
        <h2>{editing === "new" ? "Log a period" : "Edit period"}</h2>
        <PeriodEditor
          ownerId={ownerId}
          period={editing === "new" ? null : editing}
          defaultEnd={closeAt}
          all={periods}
          today={today}
          onDone={doneEditing}
        />
      </section>
    );
  }

  return (
    <>
      <section className="tile blk-rose" aria-label="Period">
        <TileSnow seed={5} />
        <div className="tile-icon">
          <PixelIcon name="drop" size={24} />
        </div>
        <p className="tile-label">Period</p>
        <p className="tile-value">{ongoing ? `Day ${day}` : "Not now"}</p>
        <div className="tile-actions">
          {ongoing ? (
            ongoing.end_date === today ? (
              <p className="tile-note">Ends today ✓</p>
            ) : (
              <button
                className="btn ink sm"
                onClick={() => ended(ongoing)}
              >
                It ended
              </button>
            )
          ) : (
            <button
              className="btn ink sm"
              onClick={started}
            >
              It started
            </button>
          )}
          <button
            className="btn link xs"
            onClick={() => setEditing(ongoing ?? "new")}
          >
            {ongoing ? "Change dates" : "Another day"}
          </button>
        </div>
      </section>

      {check && (
        <section
          className="card warn span-2 stack small"
          aria-label="Period check"
        >
          <span>
            {checkAge < MAX_OPEN_BLEED
              ? `Your period started ${format(parseISO(check.start_date), "d MMM")}. Is it still going?`
              : `Your period from ${format(parseISO(check.start_date), "d MMM")} has no end date. When did it end?`}
          </span>
          <div className="row">
            {checkAge < MAX_OPEN_BLEED && (
              <button className="btn ink sm" onClick={() => stillGoing(check)}>
                Still bleeding
              </button>
            )}
            <button className="btn ink sm" onClick={() => closeOn(check)}>
              It ended on…
            </button>
            <button className="btn link xs" onClick={() => notAPeriod(check)}>
              Not a period
            </button>
          </div>
        </section>
      )}
    </>
  );
}
