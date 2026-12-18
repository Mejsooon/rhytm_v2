import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { todayIso } from "@/components/controls/calendar-math";
import { ModuleHeader } from "@/components/shell/module-header";
import { CalendarView } from "@/features/calendar/calendar-view";
import {
  loadCalendar,
  loadCalendarProfile,
  loadPageDates,
  loadRenewals,
  loadTerms,
  minutesNow,
} from "@/features/calendar/load-calendar";
import { loadCalendarSettings } from "@/features/calendar/settings";
import { loadModules } from "@/features/modules/load-modules";
import { loadCalendarProjects } from "@/features/projects/load-calendar-projects";
import { loadBlockHabits } from "@/features/habits/load-habits";
import { addDays, parseCalendarParams, viewRange } from "@/features/calendar/view-range";
import { loadTripEvents } from "@/features/travel/load-travel";
import { createClient } from "@/lib/supabase/server";

type Parametry = Promise<{
  widok?: string;
  data?: string;
  nowy?: string;
  godzina?: string;
  tytul?: string;
  projekt?: string | string[];
}>;

const GODZINA = /^([01]\d|2[0-3]):[0-5]\d$/;

// Dane zależą od ciasteczek i adresu → connection + Suspense (jak /dzis)
async function Kalendarz({ searchParams }: { searchParams: Parametry }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // Profil najpierw: dzisiejsza data i początek tygodnia wyznaczają zakres zapytań
  const [profil, ustawienia] = await Promise.all([
    loadCalendarProfile(supabase, user.id),
    loadCalendarSettings(supabase, user.id),
  ]);
  const dzis = todayIso(profil.timezone);
  const parametry = await searchParams;
  const { view: widokZAdresu, date } = parseCalendarParams(parametry, dzis);
  const jawnyWidok =
    parametry.widok === "dzien" ||
    parametry.widok === "tydzien" ||
    parametry.widok === "miesiac";
  // ?widok=agenda: zakładka „Agenda” (tydzień z `data`)
  const agenda = parametry.widok === "agenda";
  // Bez `widok` w adresie otwiera się widok z ustawień
  const view = agenda ? "tydzien" : jawnyWidok ? widokZAdresu : ustawienia.view;
  // Dzień pokazuje pasek tygodnia z kropkami, więc dane obejmują cały tydzień
  const tydzienLubWidok = viewRange(
    view === "dzien" ? "tydzien" : view,
    date,
    profil.weekStart,
  );
  const zakres = tydzienLubWidok;
  const moduly = await loadModules(supabase, user.id);
  const wczytaneProjekty = loadCalendarProjects(supabase, user.id, zakres.from);
  // ?projekt=<id> („Zaplanuj blok” w projekcie). Kategorię zakłada albo odkrywa baza, zanim loadCalendar wczyta listę:
  // Next zapamiętuje odczyty w jednym renderze. Powtórka przy odświeżeniu niczego nie zmienia.
  const projekt = parametry.projekt ? (await wczytaneProjekty).projects.find((p) => p.id === parametry.projekt) : undefined;
  const kategoria = projekt ? await supabase.rpc("project_category") : null;
  if (kategoria?.error) console.error("Kalendarz: kategoria projektów", kategoria.error);
  // Odnowienia subskrypcji, nawyki z bloków i projekty dokłada tylko ta strona; równolegle z kalendarzem
  const [dane, odnowienia, terminy, daty, nawyki, projekty, wyjazdy, zapamietana] = await Promise.all([
    loadCalendar(supabase, user.id, zakres, profil, undefined, { withStatuses: true }),
    // Moduł usunięty z konta nie ma wpisów w Kalendarzu
    moduly.includes("pieniadze") ? loadRenewals(supabase, user.id, zakres) : { items: [], sources: [] },
    moduly.includes("nauka") ? loadTerms(supabase, user.id, zakres) : [],
    loadPageDates(supabase, user.id, zakres),
    loadBlockHabits(supabase, user.id, zakres),
    wczytaneProjekty,
    // Błąd odczytu wyjazdów nie psuje Kalendarza: bez wpisów i log
    moduly.includes("podroze")
      ? loadTripEvents(supabase, user.id, zakres, profil).catch((e: unknown) => {
          console.error("Kalendarz: wyjazdy", e);
          return undefined;
        })
      : undefined,
    kategoria?.error
      ? supabase.from("project_settings").select("category_id").eq("user_id", user.id).maybeSingle()
      : null,
  ]);

  // ?nowy=blok&data&godzina&tytul (np. z szybkiego dodawania na Dziś) → okno nowego bloku.
  // Dzień = `data` kalendarza (zła albo brak → dziś); zła albo brak godziny → najbliższa pełna
  // godzina (najpóźniej 23:00), jak „Nowy blok” na Dziś.
  const teraz = minutesNow(profil.timezone);
  // ?projekt=<id> → to samo okno z projektem: jutro o tej godzinie, jak w makiecie. Nieznany albo niedostępny projekt →
  // zwykły Kalendarz. Gdy baza nie podała kategorii: zapamiętana albo po nazwie.
  const najblizszaGodzina = Math.min((Math.floor(teraz / 60) + 1) * 60, 23 * 60);
  const nowyBlok = projekt
    ? {
        date: addDays(dzis, 1),
        startMin: najblizszaGodzina,
        title: projekt.title.slice(0, 120),
        categoryId:
          kategoria?.data ??
          zapamietana?.data?.category_id ??
          dane.categories
            .filter((k) => k.name.trim().toLowerCase() === "projekty")
            .sort((a, b) => Number(a.hidden) - Number(b.hidden) || a.position - b.position)
            .at(0)?.id ??
          null,
        project: { ...projekt, origin: "project" as const },
      }
    : parametry.nowy === "blok"
      ? {
          date,
          startMin:
            parametry.godzina && GODZINA.test(parametry.godzina)
              ? Number(parametry.godzina.slice(0, 2)) * 60 +
                Number(parametry.godzina.slice(3, 5))
              : najblizszaGodzina,
          title: (parametry.tytul ?? "").slice(0, 120),
        }
      : null;

  return (
    <CalendarView
      view={view}
      date={date}
      today={dzis}
      nowMinutes={teraz}
      data={{ ...dane, ...projekty, habits: nawyki, trips: wyjazdy }}
      renewals={odnowienia}
      terms={terminy}
      pageDates={daty}
      newBlock={nowyBlok}
      settings={ustawienia}
      agenda={agenda}
    />
  );
}

export default function KalendarzPage({
  searchParams,
}: {
  searchParams: Parametry;
}) {
  return (
    <Suspense fallback={<ModuleHeader title="Kalendarz" />}>
      <Kalendarz searchParams={searchParams} />
    </Suspense>
  );
}
