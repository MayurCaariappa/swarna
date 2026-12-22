import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import {
  db,
  hasContent,
  type PeriodRow,
  type TrackingRow,
} from "../data/db";
import { useAllDailyLogs, usePillLogs } from "../data/hooks";
import {
  discoveries,
  NO_MEMORY,
  pickDiscovery,
  type DiscoveryMemory,
} from "../lib/discovery";
import { discoveriesOn } from "../lib/discoverySetting";
import { PixelIcon } from "./ui/PixelIcon";

// What she has already been shown. Kept in the phone's database (not synced),
// so signing out wipes it with everything else.
const memoryKey = (ownerId: string) => `discovery.${ownerId}`;
const readMemory = async (ownerId: string): Promise<DiscoveryMemory> => {
  const row = await db.meta.get(memoryKey(ownerId));
  return row ? (JSON.parse(row.value) as DiscoveryMemory) : NO_MEMORY;
};

/** One line from her own logs, shown for the rest of the day once she checks in. */
export default function DiscoveryCard({
  ownerId,
  tracking,
  periods,
  today,
}: {
  ownerId: string;
  tracking: TrackingRow | null;
  periods: PeriodRow[];
  today: string;
}) {
  const [on] = useState(() => discoveriesOn(ownerId));
  const logs = useAllDailyLogs(ownerId);
  const pill = usePillLogs(ownerId, today, today);
  const memory = useLiveQuery(() => readMemory(ownerId), [ownerId]);

  const checkedIn = Boolean(
    pill?.has(today) ||
    logs?.some((l) => l.date === today && hasContent(l)) ||
    periods.some((p) => p.start_date === today || p.end_date === today),
  );
  const list = useMemo(
    () =>
      on && checkedIn && logs ? discoveries(tracking, periods, logs, today) : [],
    [on, checkedIn, tracking, periods, logs, today],
  );

  useEffect(() => {
    if (!list.length) return;
    void db.transaction("rw", db.meta, async () => {
      const before = await readMemory(ownerId);
      const after = pickDiscovery(list, before, today);
      if (after !== before)
        await db.meta.put({
          key: memoryKey(ownerId),
          value: JSON.stringify(after),
        });
    });
  }, [list, ownerId, today]);

  // Looked up fresh, so correcting a log also corrects (or removes) the line.
  const shown =
    memory?.today?.date === today
      ? list.find((d) => d.id === memory.today!.id)
      : undefined;
  if (!shown) return null;

  return (
    <section className="discovery" aria-labelledby="discovery-title">
      <span className="tile-icon">
        <PixelIcon name="bulb" size={24} />
      </span>
      <div>
        <h2 id="discovery-title">From your logs</h2>
        <p>{shown.text}</p>
      </div>
    </section>
  );
}
