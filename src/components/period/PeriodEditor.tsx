import { useState } from "react";
import { deletePeriod, restorePeriod, savePeriod } from "../../data/actions";
import { useToast } from "../ui/Toast";
import type { PeriodRow } from "../../data/db";
import { periodEnd, usualBleed } from "../../lib/cycle";
import { useConfirm } from "../ui/Confirm";

interface Props {
  ownerId: string;
  period: PeriodRow | null; // null = new
  defaultStart?: string;
  /** Closing an open period: start with "Still bleeding" off and this end. */
  defaultEnd?: string;
  all: PeriodRow[];
  today: string;
  onDone: () => void;
}

/** Add or edit a period with explicit start / end dates. */
export default function PeriodEditor({
  ownerId,
  period,
  defaultStart,
  defaultEnd,
  all,
  today,
  onDone,
}: Props) {
  const [start, setStart] = useState(
    period?.start_date ?? defaultStart ?? today,
  );
  // Never assume she's still bleeding: a new period starts with no end picked
  // and "Still bleeding" off, so she chooses one or the other.
  const [ongoing, setOngoing] = useState(
    Boolean(period) && period!.end_date === null && !defaultEnd,
  );
  const [end, setEnd] = useState(defaultEnd ?? period?.end_date ?? "");
  const confirm = useConfirm();
  const toast = useToast();

  const finalEnd = ongoing ? null : end || null;
  const usual = usualBleed(all);
  const overlap = all.find(
    (p) =>
      p.id !== period?.id &&
      p.start_date <= (finalEnd ?? today) &&
      start <= periodEnd(p, today, usual),
  );
  const error = !start
    ? "Pick a start date"
    : start > today
      ? "Start can't be in the future"
      : !ongoing && !finalEnd
        ? "Pick the end date, or switch on “Still bleeding”"
      : finalEnd && finalEnd < start
        ? "End must be on or after the start"
        : finalEnd && finalEnd > today
          ? "End can't be in the future — switch on “Still bleeding” instead"
        : overlap
          ? "This overlaps another logged period"
          : "";

  async function save() {
    if (error) return;
    await savePeriod(ownerId, period?.id ?? null, start, finalEnd);
    toast(period ? "Period updated · saved" : "Period saved");
    onDone();
  }

  async function remove() {
    if (!period) return;
    const ok = await confirm({
      title: "Delete this period?",
      message: "It's removed from your calendar, stats and your partner's view.",
      action: "Delete",
      danger: true,
    });
    if (!ok) return;
    const before = { ...period };
    await deletePeriod(period);
    toast("Period deleted", () => restorePeriod(before));
    onDone();
  }

  return (
    <div className="stack">
      <div className="row">
        <label>
          Started
          <input
            type="date"
            value={start}
            max={today}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          Ended
          <input
            type="date"
            value={end}
            min={start}
            max={today}
            disabled={ongoing}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
      </div>
      <label className="toggle-row">
        <span>Still bleeding</span>
        <input
          type="checkbox"
          className="switch"
          checked={ongoing}
          onChange={(e) => setOngoing(e.target.checked)}
        />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button
          className="btn primary"
          disabled={Boolean(error)}
          onClick={save}
        >
          Save
        </button>
        <button className="btn" onClick={onDone}>
          Cancel
        </button>
      </div>
      {period && (
        <button className="btn link danger" onClick={remove}>
          Delete this period
        </button>
      )}
    </div>
  );
}
