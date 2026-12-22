import { format, parseISO } from "date-fns";
import { useAuth } from "../auth/AuthProvider";
import Disclaimer from "../components/Disclaimer";
import DiscoveryCard from "../components/DiscoveryCard";
import InviteHint from "../components/InviteHint";
import WelcomeCard from "../components/WelcomeCard";
import { HomeStack } from "../components/season/Decorations";
import { useFestiveToday } from "../components/season/festive";
import PageHeader from "../components/ui/PageHeader";
import LogTodayCard from "../components/log/LogTodayCard";
import NaturalToday from "../components/period/NaturalToday";
import PeriodCard from "../components/period/PeriodCard";
import PackSetup from "../components/pill/PackSetup";
import PillToday from "../components/pill/PillToday";
import { usePeriods, useTracking } from "../data/hooks";
import { greeting } from "../lib/greeting";
import { seasonGreeting } from "../lib/season";
import { useToday } from "../lib/useToday";

export default function Today() {
  const { profile, session, link } = useAuth();
  const ownerId = session!.user.id;
  const today = useToday();
  const festive = useFestiveToday(ownerId);
  const tracking = useTracking(ownerId);
  const periods = usePeriods(ownerId);
  const ready = tracking !== undefined && periods !== undefined;

  const tiles = ready && (
    <>
      <DiscoveryCard
        ownerId={ownerId}
        tracking={tracking}
        periods={periods}
        today={today}
      />
      <div className="quick">
        <PeriodCard ownerId={ownerId} periods={periods} today={today} />
        <LogTodayCard ownerId={ownerId} today={today} />
      </div>
    </>
  );

  return (
    <HomeStack festive={festive}>
      <PageHeader
        eyebrow={format(parseISO(today), "EEEE d MMM")}
        title={
          (festive && seasonGreeting(today)) ||
          `${greeting()
            .replace("Good ", "")
            .replace(/^./, (c) => c.toUpperCase())}, ${profile?.display_name ?? ""}`
        }
      />

      <WelcomeCard />

      {!ready ? (
        <div className="blk blk-lilac skeleton" aria-hidden />
      ) : tracking?.mode === "natural" ? (
        <NaturalToday tracking={tracking} periods={periods} today={today}>
          {tiles}
        </NaturalToday>
      ) : tracking?.pack_start_date ? (
        <PillToday ownerId={ownerId} tracking={tracking} today={today}>
          {tiles}
        </PillToday>
      ) : (
        <PackSetup ownerId={ownerId} today={today} />
      )}

      {/* The hint and disclaimer wait for the hero, so they don't jump down when it appears. */}
      {ready && !link && <InviteHint ownerId={ownerId} />}

      {ready && <Disclaimer />}
    </HomeStack>
  );
}
