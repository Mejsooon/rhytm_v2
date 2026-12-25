import Bell from "lucide-react-native/icons/bell";
import Bike from "lucide-react-native/icons/bike";
import CalendarPlus from "lucide-react-native/icons/calendar-plus";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import Footprints from "lucide-react-native/icons/footprints";
import ListChecks from "lucide-react-native/icons/list-checks";
import Moon from "lucide-react-native/icons/moon";
import Plus from "lucide-react-native/icons/plus";
import Zap from "lucide-react-native/icons/zap";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { type RefObject, useCallback, useMemo, useRef, useState } from "react";
import { Linking } from "react-native";

import { refOf } from "@/features/assistant/ref";
import type { IsoDate } from "@/components/controls/calendar-math";
import type { TodayBlock } from "@/features/today/status-model";
import { dm, hoursText, localClock } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card } from "~/components/card";
import { Menu } from "~/components/menu";
import { Place } from "~/components/place";
import { AccountButton, RoundButtons } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useEntries } from "~/data/changes";
import { useScreen } from "~/data/screens";
import { askForPush } from "~/push/register";
import { colors } from "~/theme";
import { useNow } from "~/utils/use-now";
import { useAskAssistant } from "~/screens/assistant/places";

import { type AddStart, AddSheet } from "./add-sheet";
import { type Day, type LoadedDay, MEALS_LATER, readDay, withChanges } from "./day";
import { isClosed } from "./draft";
import { NowCard } from "./now-card";
import { ReturnCard } from "./return-card";
import { Flow, Habits, Numbers, ToConfirm, Week, WorthKnowing } from "./sections";
import { type OpenSheet, type SheetName, TodaySheet } from "./sheets";
import { FirstSteps, FreeDay, Loading } from "./starts";
import { SummarySheet } from "./summary-sheet";
import { Trip } from "./trip";
import { useActions } from "./use-actions";
import { awayText, blocksText, clockText, dayText, freeDayName, weekdayName } from "./words";

const DAY_SKY = require("../../../assets/today/day.png");
const DAWN_SKY = require("../../../assets/today/dawn.png");

const ADDING: { label: string; Icon: typeof Plus; start: AddStart }[] = [
  { label: "Szybko dodaj", Icon: Zap, start: "quick" },
  { label: "Dodaj blok", Icon: CalendarPlus, start: "block" },
  { label: "Nowy nawyk", Icon: ListChecks, start: "habit" },
  { label: "Zapisz bieg", Icon: Footprints, start: "run" },
  { label: "Zapisz trening", Icon: Dumbbell, start: "gym" },
  { label: "Dodaj aktywność", Icon: Bike, start: "other" },
  { label: "Zapisz sen", Icon: Moon, start: "sleep" },
];

export function Today() {
  const router = useRouter();
  const toast = useToast();
  const now = useNow();
  const { data: loaded, loadedAt, hasFailed, refresh } = useScreen("today");
  const entries = useEntries();
  const [postponed, setPostponed] = useState<string[]>([]);
  const data = useMemo(() => loaded && withChanges(loaded, entries.values(), loadedAt), [loaded, entries, loadedAt]);
  const day = useMemo(() => data && readDay(data, now, postponed), [data, now, postponed]);
  const [isMenuOpen, setMenuOpen] = useState(false);
  const touchedAt = useRef(0);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useFocusEffect(useCallback(() => closeMenu, [closeMenu]));
  const [adding, setAdding] = useState<Adding | null>(null);
  const add = (start: AddStart) => setAdding((last) => ({ start, isOpen: true, id: (last?.id ?? 0) + 1 }));
  // Opened from another tab: `link` makes the same form work twice. It waits for the day.
  const { dodaj, link } = useLocalSearchParams<{ dodaj?: string; link?: string }>();
  const [usedLink, setUsedLink] = useState<string>();
  if (link !== usedLink && data) {
    setUsedLink(link);
    const linked = ADDING.find((item) => item.start === dodaj)?.start;
    if (linked && (linked === "quick" || !isClosed(linked, data))) add(linked);
  }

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
      left={<AccountButton name={name} onPress={() => router.navigate("/moduly/ustawienia")} />}
      right={
        <RoundButtons
          actions={[
            { Icon: Bell, label: "Powiadomienia", onPress: () => router.navigate("/dzis/powiadomienia") },
            { Icon: Plus, label: "Dodaj", onPress: () => (data && day ? setMenuOpen(true) : toast("Dzień jeszcze się nie wczytał.")) },
          ]}
        />
      }
      overlay={
        isMenuOpen &&
        data && <Menu label="Dodaj" items={ADDING.filter(({ start }) => start === "quick" || !isClosed(start, data)).map(({ start, ...item }) => ({ ...item, onPress: () => add(start) }))} onClose={closeMenu} />
      }
      onTouch={() => {
        touchedAt.current = Date.now();
      }}
      onTitleLongPress={__DEV__ ? () => router.push("/podglad") : undefined}
    >
      {data && day ? (
        <Content data={data} day={day} mode={mode} isFresh={isFresh} homeToday={localClock(day.home, now).today} touchedAt={touchedAt} refresh={refresh} postpone={(key, isLater) => setPostponed((keys) => (isLater ? [...keys, key] : keys.filter((other) => other !== key)))} adding={adding} onAdd={add} onAddClose={(id) => setAdding((last) => (last?.id === id ? { ...last, isOpen: false } : last))} />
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
type Adding = { start: AddStart; isOpen: boolean; id: number };
type ContentProps = { data: LoadedDay; day: Day; mode: Start; isFresh: boolean; homeToday: IsoDate; touchedAt: RefObject<number>; refresh: () => Promise<void>; postpone: (key: string, isLater: boolean) => void; adding: Adding | null; onAdd: (start: AddStart) => void; onAddClose: (id: number) => void };

function Content({ data, day, mode, isFresh, homeToday, touchedAt, refresh, postpone, adding, onAdd, onAddClose }: ContentProps) {
  const router = useRouter();
  const toast = useToast();
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const [isOpen, setOpen] = useState(false);
  const [summary, setSummary] = useState({ id: 0, isOpen: false });
  const actions = useActions(data, day, refresh, () => setOpen(false));
  const open = (name: SheetName, block?: TodayBlock) => {
    setSheet((now) => ({ name, key: block?.key ?? null, id: (now?.id ?? 0) + 1 }));
    setOpen(true);
  };
  async function turnOnPush() {
    const answer = await askForPush();
    if (answer === "blocked") return void Linking.openSettings();
    if (answer === "on") void refresh();
    if (answer !== "refused") toast(answer === "on" ? "Przypomnienia włączone" : "Nie udało się włączyć przypomnień. Spróbuj ponownie.");
  }
  const ask = useAskAssistant();
  const onTab = (name: "kalendarz" | "nawyki" | "moduly") => router.navigate(`/${name}`);
  const parts = { data, day, actions, onOpen: open, onTab };
  const isOrdinary = mode === null && !day.onTrip;
  const hasSteps = mode === "new" || (day.hasSteps && !day.trip);

  return (
    <>
      {mode === "free" && <FreeDay key={`${day.today}:${isFresh}`} data={data} day={day} actions={actions} onTemplate={() => open("template")} />}
      {hasSteps && <FirstSteps data={data} day={day} actions={actions} onStep={(step) => (step === "push" ? void turnOnPush() : onAdd(STEP_FORMS[step]))} />}
      <NowCard
        {...parts}
        onLater={(b) => {
          postpone(b.key, true);
          toast("Zapytamy później");
        }}
        onSummary={() => setSummary(({ id }) => ({ id: id + 1, isOpen: true }))}
      />
      {data.returnCard?.today === homeToday && <ReturnCard key={`return ${homeToday}`} data={data.returnCard} touchedAt={touchedAt} refresh={refresh} />}
      {day.trip && <Trip data={data} day={day} actions={actions} onTrip={(place, today) => (place === "expense" ? onAdd("expense") : router.navigate({ pathname: place === "map" ? "/moduly/podroze/mapa/[id]" : "/moduly/podroze/wyjazd/[id]", params: { id: day.trip!.data.trip.id, ...(place === "map" && today && { day: String(today) }) } }))} />}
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
      {adding && <AddSheet key={`add ${adding.id}`} start={adding.start} isOpen={adding.isOpen} onClose={() => onAddClose(adding.id)} data={data} day={day} actions={actions} />}
      {summary.id > 0 && <SummarySheet key={`summary ${summary.id}`} isOpen={summary.isOpen} onClose={() => setSummary({ ...summary, isOpen: false })} data={data} day={day} actions={actions} onMealsLater={(isLater) => postpone(MEALS_LATER, isLater)} />}
      {sheet && <TodaySheet sheet={sheet} isOpen={isOpen} onClose={() => setOpen(false)} data={data} day={day} actions={actions} onOpen={open} onAsk={(block) => { setOpen(false); ask({ kind: "block", module: "calendar", label: block.title, detail: dayText(block.day, day.today), ref: refOf(block.blockId) }); }} />}
    </>
  );
}

const STEP_FORMS = { blok: "block", nawyk: "habit", sen: "sleep", trening: "gym" } as const;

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
