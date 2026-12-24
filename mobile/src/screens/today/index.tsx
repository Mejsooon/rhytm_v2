import Bell from "lucide-react-native/icons/bell";
import Plus from "lucide-react-native/icons/plus";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { TodayBlock } from "@/features/today/status-model";
import { dm, hoursText, localClock } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Place } from "~/components/place";
import { AccountButton, RoundButtons } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useEntries } from "~/data/changes";
import { useScreen } from "~/data/screens";
import { colors } from "~/theme";

import { type Day, type LoadedDay, readDay, withChanges } from "./day";
import { NowCard } from "./now-card";
import { Flow, Habits, Numbers, ToConfirm, Week, WorthKnowing } from "./sections";
import { type OpenSheet, type SheetName, TodaySheet } from "./sheets";
import { FirstSteps, FreeDay, Loading } from "./starts";
import { Trip } from "./trip";
import { useActions } from "./use-actions";
import { awayText, blocksText, clockText, freeDayName, weekdayName } from "./words";

const DAY_SKY = require("../../../assets/today/day.png");
const DAWN_SKY = require("../../../assets/today/dawn.png");

// Exact to the minute, also right after coming back to the app
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(timer);
      setNow(new Date());
      timer = setTimeout(wait, 60_000 - (Date.now() % 60_000) + 50);
    };
    timer = setTimeout(wait, 60_000 - (Date.now() % 60_000) + 50);
    const app = AppState.addEventListener("change", (state) => state === "active" && wait());
    return () => {
      clearTimeout(timer);
      app.remove();
    };
  }, []);
  return now;
}

export function Today() {
  const router = useRouter();
  const toast = useToast();
  const now = useNow();
  const { data: loaded, loadedAt, hasFailed, refresh } = useScreen("today");
  const entries = useEntries();
  const [postponed, setPostponed] = useState<string[]>([]);
  const data = useMemo(() => loaded && withChanges(loaded, entries.values(), loadedAt), [loaded, entries, loadedAt]);
  const day = useMemo(() => data && readDay(data, now, postponed), [data, now, postponed]);
  const notYet = (what: string) => toast(`${what}: jeszcze nie działa w tej wersji aplikacji.`);

  // A day that began free or with the first steps stays so: what is added there must not take the list away at once
  const [begun, setBegun] = useState<{ day: IsoDate; mode: Start } | null>(null);
  const start: Start = day?.mode === "free" || day?.mode === "new" ? day.mode : null;
  // Not decided by the copy from the disk: it may not know today's blocks yet
  const [openedAt] = useState(() => Date.now());
  const isFresh = loadedAt >= openedAt;
  if (day && isFresh && (begun?.day !== day.today || (!begun.mode && start))) setBegun({ day: day.today, mode: start });
  const mode = day?.trip ? null : begun?.day === day?.today && begun ? begun.mode : start;

  const isOld = data !== null && day === null;
  const name = data?.profile.displayName ?? "";
  const { title, titleEnd, lead, hero } = headerOf(data, day, mode, now);
  return (
    <Place
      large
      title={title}
      titleEnd={titleEnd}
      lead={lead}
      hero={hero}
      left={<AccountButton name={name} onPress={() => notYet("Konto i ustawienia")} />}
      right={
        <RoundButtons
          actions={[
            { Icon: Bell, label: "Powiadomienia", onPress: () => notYet("Powiadomienia") },
            { Icon: Plus, label: "Dodaj", onPress: () => notYet("Dodawanie") },
          ]}
        />
      }
      onTitleLongPress={__DEV__ ? () => router.push("/podglad") : undefined}
    >
      {data && day ? (
        <Content data={data} day={day} mode={mode} isFresh={isFresh} refresh={refresh} notYet={notYet} onLater={(b) => setPostponed([...postponed, b.key])} />
      ) : hasFailed || isOld ? (
        <Card style={{ padding: 20, gap: 14 }}>
          <Txt color={colors.secondary}>{isOld ? "Ten dzień nie jest jeszcze zapisany w telefonie. Połącz się z internetem, żeby go wczytać." : "Nie udało się wczytać dnia. Sprawdź internet i spróbuj ponownie."}</Txt>
          <Button label="Spróbuj ponownie" onPress={() => void refresh()} />
        </Card>
      ) : (
        <Loading />
      )}
    </Place>
  );
}

type Start = "free" | "new" | null;
type ContentProps = { data: LoadedDay; day: Day; mode: Start; isFresh: boolean; refresh: () => Promise<void>; notYet: (what: string) => void; onLater: (block: TodayBlock) => void };

function Content({ data, day, mode, isFresh, refresh, notYet, onLater }: ContentProps) {
  const router = useRouter();
  const toast = useToast();
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const [isOpen, setOpen] = useState(false);
  const actions = useActions(data, day, refresh, () => setOpen(false));
  const open = (name: SheetName, block?: TodayBlock) => {
    setSheet((now) => ({ name, key: block?.key ?? null, id: (now?.id ?? 0) + 1 }));
    setOpen(true);
  };
  const onTab = (name: "kalendarz" | "nawyki" | "moduly") => router.navigate(`/${name}`);
  const parts = { data, day, actions, onOpen: open, onTab };
  const isOrdinary = mode === null && !day.onTrip;
  const hasSteps = mode === "new" || (day.hasSteps && !data.hasStats && !day.trip);

  return (
    <>
      {mode === "free" && <FreeDay key={`${day.today}:${isFresh}`} data={data} day={day} actions={actions} onTemplate={() => open("template")} />}
      {hasSteps && <FirstSteps data={data} day={day} actions={actions} onStep={() => notYet("Dodawanie")} />}
      <NowCard
        {...parts}
        onLater={(b) => {
          onLater(b);
          toast("Zapytamy później");
        }}
        onSummary={() => notYet("Podsumowanie dnia")}
      />
      {day.trip && <Trip data={data} day={day} actions={actions} onTrip={(place) => notYet({ trip: "Podróże", expense: "Dodawanie wydatku", map: "Mapa wyjazdu" }[place])} />}
      {isOrdinary && <Numbers data={data} day={day} />}
      <ToConfirm {...parts} />
      <Flow {...parts} />
      <Habits {...parts} />
      {isOrdinary && !day.trip && (
        <>
          <Week day={day} onTab={onTab} />
          <WorthKnowing {...parts} onMoney={() => onTab("moduly")} />
        </>
      )}
      {sheet && <TodaySheet sheet={sheet} isOpen={isOpen} onClose={() => setOpen(false)} data={data} day={day} actions={actions} onOpen={open} onAsk={() => { setOpen(false); router.push("/asystent"); }} />}
    </>
  );
}

function headerOf(data: LoadedDay | null, day: Day | null, mode: Start, now: Date): { title: string; titleEnd?: string; lead?: string; hero?: number } {
  const date = day?.today ?? localClock(data?.profile.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, now).today;
  const plain = { title: weekdayName(date), titleEnd: dm(date) };
  if (!data || !day) return plain;
  const { clock, displayName } = data.profile;
  const time = clockText(day.nowMin, clock);
  if (day.trip && day.onTrip) {
    const leaving = day.rows.find((row) => row.kind === "trip" && row.startMin > day.nowMin);
    if (day.trip.away) return { ...plain, lead: awayText(time, day.timezone, day.home, now) };
    if (leaving && day.trip.today === day.trip.data.trip.start) return { ...plain, lead: `Jest ${time}. Za ${hoursText(leaving.startMin - day.nowMin)} ${leaving.title.startsWith("Lot") ? "masz lot" : leaving.title}.` };
    return plain;
  }
  if (mode === "new") return { title: `Cześć${displayName ? `, ${displayName}` : ""}!`, hero: DAWN_SKY, lead: "Zacznij od jednego bloku. Reszta ekranu wypełni się sama." };
  if (mode === "free") {
    const left = 1380 - day.nowMin;
    const { total } = day.counts;
    const lead = total ? `${blocksText(total)} w planie. Reszta dnia jest wolna.` : left > 0 ? `Nic nie zaplanowane. Odpocznij albo dodaj coś na te ${hoursText(left)} do ${clockText(1380, clock)}.` : "Nic nie zaplanowane. Odpocznij.";
    return { title: freeDayName(day.today), hero: DAY_SKY, lead };
  }
  return plain;
}
