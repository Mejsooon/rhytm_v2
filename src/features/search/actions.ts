"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { todayIso } from "@/components/controls/calendar-math";
import { expandOccurrences } from "@/features/calendar/occurrences";
import type { BlockRow, ExceptionRow } from "@/features/calendar/occurrences";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { loadRecipeCount } from "@/features/food/load-food";
import { mealOf, type Meal } from "@/features/food/model";
import { currentStreak } from "@/features/habits/model";
import type { Checks } from "@/features/habits/model";
import { mapHabits } from "@/features/habits/load-habits";
import { loadLearnCount } from "@/features/learn/load-learn";
import { BOOK_STATUS, COURSE_STATUS, type BookStatus, type Course } from "@/features/learn/model";
import { loadModules } from "@/features/modules/load-modules";
import { withoutRemovedModules } from "@/features/modules/model";
import { MOVED_PAGES, NOT_MOVED } from "@/features/pages/catalog";
import { bezOgonkow } from "@/features/pages/table-model";
import { rowsLabel } from "@/features/pages/rows-label";
import { loadProjectCount } from "@/features/projects/load-projects";
import { PROJECT_STATUS, type ProjectStatus } from "@/features/projects/model";
import { formatKm, plPlural } from "@/features/sport/model";
import { loadTripCount } from "@/features/travel/load-travel";
import { rangeText, whenText } from "@/features/travel/model";
import { createClient } from "@/lib/supabase/server";
import { formatClockTime, safeTimezone } from "@/lib/time/timezones";

// Wyszukiwanie globalne (ekran /szukaj): strony i wiersze tabel, bloki kalendarza, nawyki, sport, książki, kursy, projekty i ich zadania, wyjazdy z planem i rezerwacjami, przepisy.
// Tylko dane zalogowanego użytkownika (RLS + jawny filtr user_id). Sejf: nigdy pola Sekret
// ani wiersze modułu Hasła — te wiersze nie są nawet pobierane.

export type SearchItem = { title: string; meta: string; href: string };
export type SearchGroup = {
  title: "Moduły" | "Strony" | "Wiersze stron" | "Kalendarz" | "Sport" | "Nawyki i sen" | "Nauka" | "Projekty" | "Podróże" | "Odżywianie";
  items: SearchItem[];
};
export type SearchResult =
  | { ok: true; groups: SearchGroup[] }
  | { ok: false; message: string };

const LIMIT = 5;
const MIN_ZNAKOW = 2;
const MAX_ZNAKOW = 80;
// Okno szukania najbliższego wystąpienia bloku i zakres odhaczeń do serii
const DNI_DO_PRZODU = 60;
const DNI_ODHACZEN = 366;
const DNI = ["", "pn", "wt", "śr", "czw", "pt", "sob", "nd"];

const frazaSchema = z.string().trim().max(MAX_ZNAKOW, "Fraza jest za długa.");

export async function searchAll(q: string): Promise<SearchResult> {
  const sprawdzona = frazaSchema.safeParse(q);
  if (!sprawdzona.success) {
    return { ok: false, message: sprawdzona.error.issues[0]?.message ?? "Nieprawidłowa fraza." };
  }
  // PostgREST zamienia `*` w ilike na `%` i nie da się go escapować, więc gwiazdki usuwamy z frazy
  const fraza = sprawdzona.data.replace(/\*/g, "").trim();
  // Za krótka fraza = stan pusty, bez żadnych zapytań
  if (fraza.length < MIN_ZNAKOW) return { ok: true, groups: [] };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // Wzorzec ilike: \ % _ są zwykłymi znakami frazy, nie symbolami wieloznacznymi
  const wzorzec = `%${fraza.replace(/[\\%_]/g, (znak) => `\\${znak}`)}%`;

  // Wartość w cudzysłowie dla .or() (przecinki i nawiasy we frazie nie rozbijają filtra): \ i " poprzedza \
  const wCudzyslowie = `"${wzorzec.replace(/[\\"]/g, (znak) => `\\${znak}`)}"`;
  const pasujeNauka = ["nauka", "ksiazki", "kursy"].some((nazwa) => nazwa.includes(bezOgonkow(fraza)));
  const pasujaProjekty = "projekty".includes(bezOgonkow(fraza));
  const pasujaPodroze = ["podroze", "wyjazdy"].some((nazwa) => nazwa.includes(bezOgonkow(fraza)));
  const pasujeOdzywianie = ["odzywianie", "przepisy"].some((nazwa) => nazwa.includes(bezOgonkow(fraza)));

  // Krok 1: równolegle, każde zapytanie z user_id i limitem
  const [
    profilWynik, stronyWynik, polaWynik, blokiWynik, nawykiWynik, sportWynik, szablonyWynik, cwiczeniaWynik, ksiazkiWynik, kursyWynik, wToku,
    projektyWynik, zadaniaWynik, ileProjektow, przepisyWynik, ilePrzepisow, wyjazdyWynik, punktyWynik, rezerwacjeWynik,
  ] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("timezone, week_start, clock")
        .eq("user_id", user.id)
        .maybeSingle(),
      // Strony użytkownika z liczbą wierszy głównych i systemowe (Hasła wyłącznie po tytule i bez licznika wierszy); bez dawnych stron Książek i Projektów
      supabase
        .from("pages")
        .select("id, title, is_system, hidden, template_key, page_blocks(page_rows(count))")
        .eq("user_id", user.id)
        // Ukryć można było tylko dawne moduły; strony użytkownika są zawsze
        .or("hidden.eq.false,is_system.eq.false")
        .or(NOT_MOVED)
        .is("deleted_at", null)
        .is("page_blocks.deleted_at", null)
        .is("page_blocks.page_rows.deleted_at", null)
        .is("page_blocks.page_rows.parent_id", null)
        .ilike("title", wzorzec)
        .order("position", { ascending: true })
        .limit(LIMIT),
      // Pola tytułowe bloków nieusuniętych na stronach nieusuniętych i nie systemowych; nigdy Sekret
      supabase
        .from("page_fields")
        .select(
          "id, block_id, page_blocks!inner(id, page_id, deleted_at, pages!inner(id, title, is_system, hidden, template_key, deleted_at))",
        )
        .eq("user_id", user.id)
        .eq("is_title", true)
        .neq("type", "secret")
        .is("page_blocks.deleted_at", null)
        .is("page_blocks.pages.deleted_at", null),
      supabase
        .from("blocks")
        .select("*, block_exceptions(*)")
        .eq("user_id", user.id)
        .ilike("title", wzorzec)
        .order("start_local", { ascending: false })
        .limit(LIMIT),
      supabase
        .from("habits")
        .select("*, habit_schedules(*)")
        .eq("user_id", user.id)
        .ilike("name", wzorzec)
        .order("name", { ascending: true })
        .limit(LIMIT),
      supabase
        .from("sport_sessions")
        .select("id, title, type, start_local, runs(distance_km)")
        .eq("user_id", user.id)
        .eq("draft", false)
        .ilike("title", wzorzec)
        .order("start_local", { ascending: false })
        .limit(LIMIT),
      supabase
        .from("workout_templates")
        .select("id, name, workout_template_items(count)")
        .eq("user_id", user.id)
        .ilike("name", wzorzec)
        .order("name", { ascending: true })
        .limit(LIMIT),
      supabase
        .from("exercises")
        .select("id, name")
        .eq("user_id", user.id)
        .ilike("name", wzorzec)
        .order("name", { ascending: true })
        .limit(LIMIT),
      supabase
        .from("learn_books")
        .select("title, author, status")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .or(`title.ilike.${wCudzyslowie},author.ilike.${wCudzyslowie}`)
        .order("title", { ascending: true })
        .limit(LIMIT),
      supabase
        .from("learn_courses")
        .select("id, title, platform, status")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .ilike("title", wzorzec)
        .order("title", { ascending: true })
        .limit(LIMIT),
      // Błąd licznika chowa tylko liczbę przy module
      pasujeNauka ? loadLearnCount(supabase, user.id).catch(() => 0) : 0,
      supabase
        .from("projects")
        .select("id, title, status, project_areas(name)")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .ilike("title", wzorzec)
        .order("title", { ascending: true })
        .limit(LIMIT),
      // Otwarte zadania żywych, niezakończonych projektów
      supabase
        .from("project_tasks")
        .select("id, title, projects!inner(id, title)")
        .eq("user_id", user.id)
        .neq("status", "done")
        .is("deleted_at", null)
        .is("projects.deleted_at", null)
        .neq("projects.status", "done")
        .ilike("title", wzorzec)
        .order("title", { ascending: true })
        .limit(LIMIT),
      pasujaProjekty
        ? loadProjectCount(supabase, user.id).catch((e) => {
            console.error("Szukaj: nie udało się policzyć projektów", e);
            return 0;
          })
        : 0,
      supabase
        .from("food_recipes")
        .select("id, name, meal, time_min")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .ilike("name", wzorzec)
        .order("name", { ascending: true })
        .limit(LIMIT),
      pasujeOdzywianie
        ? loadRecipeCount(supabase, user.id).catch((e) => {
            console.error("Szukaj: nie udało się policzyć przepisów", e);
            return 0;
          })
        : 0,
      // Wyjazdy także minione, od najnowszych
      supabase
        .from("trips")
        .select("id, title, start_date, end_date")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .or(`title.ilike.${wCudzyslowie},country.ilike.${wCudzyslowie}`)
        .order("start_date", { ascending: false })
        .limit(LIMIT),
      supabase
        .from("trip_points")
        .select("id, title, day, trips!inner(id, title)")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .is("trips.deleted_at", null)
        .or(`title.ilike.${wCudzyslowie},place.ilike.${wCudzyslowie}`)
        .order("created_at", { ascending: false })
        .limit(LIMIT),
      supabase
        .from("trip_bookings")
        .select("id, title, code, trips!inner(id, title)")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .is("trips.deleted_at", null)
        .or(`title.ilike.${wCudzyslowie},code.ilike.${wCudzyslowie}`)
        .order("created_at", { ascending: false })
        .limit(LIMIT),
    ]);

  if (
    [stronyWynik, polaWynik, blokiWynik, nawykiWynik, sportWynik, szablonyWynik, cwiczeniaWynik, ksiazkiWynik, kursyWynik].some((w) => w.error)
  ) {
    return { ok: false, message: "Nie udało się wyszukać." };
  }
  // Błąd Projektów chowa tylko ich wyniki
  for (const w of [projektyWynik, zadaniaWynik]) if (w.error) console.error("Szukaj: nie udało się przeszukać Projektów", w.error);
  // Tak samo błąd Odżywiania
  if (przepisyWynik.error) console.error("Szukaj: nie udało się przeszukać przepisów", przepisyWynik.error);
  for (const w of [wyjazdyWynik, punktyWynik, rezerwacjeWynik]) if (w.error) console.error("Szukaj: nie udało się przeszukać Podróży", w.error);

  const timezone = safeTimezone(profilWynik.data?.timezone);
  const weekStart = profilWynik.data?.week_start === "sun" ? "sun" : "mon";
  const clock = profilWynik.data?.clock === "12" ? "12" : "24";
  const dzis = todayIso(timezone);

  // Krok 2 (zależny od kroku 1): wiersze po polach tytułowych oraz odhaczenia znalezionych nawyków
  // Strona systemowa jest odrzucana jeszcze raz po stronie serwera aplikacji (obrona w głąb);
  // wiersze dawnych stron Książek i Projektów są w ich modułach
  const pola = (polaWynik.data ?? []).filter(
    (p) =>
      p.page_blocks &&
      p.page_blocks.pages &&
      p.page_blocks.pages.template_key !== "passwords" &&
      !MOVED_PAGES[p.page_blocks.pages.template_key ?? ""],
  );
  const idPolTytulowych = pola.map((p) => p.id);
  const idBlokow = [...new Set(pola.map((p) => p.block_id))];
  const nawykiWiersze = nawykiWynik.data ?? [];
  const idNawykow = nawykiWiersze.map((n) => n.id);

  const [wierszeWynik, odhaczeniaWynik, ileWyjazdow] = await Promise.all([
    idPolTytulowych.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from("page_rows")
          // Tylko wartości pól tytułowych (aliasy t0, t1…), nigdy cały `values` wiersza
          .select(["id", "block_id", ...idPolTytulowych.map((id, i) => `t${i}:values->>${id}`)].join(","))
          .eq("user_id", user.id)
          .is("deleted_at", null)
          .in("block_id", idBlokow)
          .or(idPolTytulowych.map((id) => `values->>${id}.ilike.${wCudzyslowie}`).join(","))
          .order("updated_at", { ascending: false })
          .limit(LIMIT),
    idNawykow.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from("habit_checks")
          .select("habit_id, date")
          .eq("user_id", user.id)
          .in("habit_id", idNawykow)
          .gte("date", addDays(dzis, -DNI_ODHACZEN))
          .order("date", { ascending: false })
          .limit(1000),
    pasujaPodroze
      ? loadTripCount(supabase, user.id, dzis).catch((e) => {
          console.error("Szukaj: nie udało się policzyć wyjazdów", e);
          return 0;
        })
      : 0,
  ]);
  if (wierszeWynik.error || odhaczeniaWynik.error) {
    return { ok: false, message: "Nie udało się wyszukać." };
  }

  const grupy: SearchGroup[] = [];

  // ---------- Moduły, strony użytkownika i ich wiersze ----------
  const elementyWierszy: SearchItem[] = [];
  const elementyModulow: SearchItem[] = [];
  const elementyStron: SearchItem[] = [];
  // Strona systemowa nazywa się „Subskrypcje”, a moduł „Pieniądze”: znajdują go obie nazwy
  const ukryty = pola.some(({ page_blocks: { pages: s } }) => s.is_system && s.template_key === "subscriptions" && s.hidden);
  if ((!ukryty && "pieniadze".includes(bezOgonkow(fraza))) || (stronyWynik.data ?? []).some((s) => s.is_system && s.template_key === "subscriptions")) {
    elementyModulow.push({ title: "Pieniądze", meta: "moduł", href: "/pieniadze" });
  }
  if (pasujeNauka) elementyModulow.push({ title: "Nauka", meta: wToku > 0 ? `${wToku} w toku` : "moduł", href: "/nauka" });
  if (pasujaProjekty)
    elementyModulow.push({
      title: "Projekty",
      meta: ileProjektow > 0 ? plPlural(ileProjektow, "projekt", "projekty", "projektów") : "moduł",
      href: "/projekty",
    });
  if (pasujaPodroze)
    elementyModulow.push({
      title: "Podróże",
      meta: ileWyjazdow > 0 ? plPlural(ileWyjazdow, "nadchodzący", "nadchodzące", "nadchodzących") : "moduł",
      href: "/podroze",
    });
  if (pasujeOdzywianie)
    elementyModulow.push({
      title: "Odżywianie",
      meta: ilePrzepisow > 0 ? plPlural(ilePrzepisow, "przepis", "przepisy", "przepisów") : "moduł",
      href: "/odzywianie",
    });
  for (const s of stronyWynik.data ?? []) {
    if (s.is_system) {
      if (s.template_key !== "subscriptions") elementyModulow.push({ title: s.title, meta: "moduł", href: "/hasla" });
      continue;
    }
    const wiersze = (s.page_blocks ?? []).reduce(
      (suma, b) => suma + (b.page_rows ?? []).reduce((n, r) => n + (r.count ?? 0), 0),
      0,
    );
    elementyStron.push({
      title: s.title.trim() === "" ? "Nowa strona" : s.title,
      meta: rowsLabel(wiersze),
      href: `/strony/${s.id}`,
    });
  }
  for (const w of (wierszeWynik.data ?? []) as unknown as Record<string, unknown>[]) {
    const polaBloku = pola.filter((p) => p.block_id === w.block_id);
    // Tytuł wiersza = pierwsze pole tytułowe bloku z tekstem (alias t<n> = n-te pole tytułowe)
    let tytul = "";
    for (const p of polaBloku) {
      const v = w[`t${idPolTytulowych.indexOf(p.id)}`];
      if (typeof v === "string" && v.trim() !== "") {
        tytul = v;
        break;
      }
    }
    const strona = polaBloku[0]?.page_blocks?.pages;
    if (tytul === "" || !strona) continue;
    elementyWierszy.push({
      title: tytul,
      meta: `w ${strona.title.trim() === "" ? "Nowa strona" : strona.title}`,
      href: strona.template_key === "subscriptions" && strona.is_system ? "/pieniadze/subskrypcje" : `/strony/${strona.id}?wiersz=${w.id}`,
    });
  }
  if (elementyModulow.length > 0) grupy.push({ title: "Moduły", items: elementyModulow.slice(0, LIMIT) });
  if (elementyStron.length > 0) grupy.push({ title: "Strony", items: elementyStron });
  if (elementyWierszy.length > 0) grupy.push({ title: "Wiersze stron", items: elementyWierszy });

  // ---------- Kalendarz: najbliższe wystąpienie bloku, a bez przyszłego — ostatnie ----------
  const elementyKalendarza: SearchItem[] = [];
  for (const b of blokiWynik.data ?? []) {
    const { block_exceptions: wyjatki, ...blok } = b;
    const bloki = [blok as BlockRow];
    const wyjatkiBloku = (wyjatki ?? []) as ExceptionRow[];
    const dataStartu = blok.start_local.slice(0, 10);
    let wystapienie = expandOccurrences(bloki, wyjatkiBloku, dzis, addDays(dzis, DNI_DO_PRZODU))[0];
    if (!wystapienie) {
      // Seria zakończona albo blok z przeszłości: ostatnie wystąpienie sprzed dziś
      const od = dataStartu > addDays(dzis, -400) ? dataStartu : addDays(dzis, -400);
      const dawne = expandOccurrences(bloki, wyjatkiBloku, od, addDays(dzis, -1));
      wystapienie = dawne[dawne.length - 1];
    }
    const data = wystapienie?.date ?? dataStartu;
    const start = wystapienie
      ? wystapienie.startMin
      : Number(blok.start_local.slice(11, 13)) * 60 + Number(blok.start_local.slice(14, 16));
    const czasStartu = formatClockTime(Math.floor(start / 60), start % 60, clock);
    // Dziś pokazujemy zakres godzin, w inne dni sam początek
    let czas = czasStartu;
    if (data === dzis && wystapienie) {
      const koniec = (start + wystapienie.durationMin) % 1440;
      czas = `${czasStartu}–${formatClockTime(Math.floor(koniec / 60), koniec % 60, clock)}`;
    }
    const dzien =
      data === dzis ? "dziś" : `${DNI[weekdayOf(data)]} ${data.slice(8, 10)}.${data.slice(5, 7)}`;
    elementyKalendarza.push({
      title: blok.title,
      meta: `${dzien} ${czas}`,
      href: `/kalendarz?widok=dzien&data=${data}`,
    });
  }
  if (elementyKalendarza.length > 0) grupy.push({ title: "Kalendarz", items: elementyKalendarza });

  // ---------- Sport: najnowsze sesje ----------
  const elementySportu: SearchItem[] = [];
  for (const s of sportWynik.data ?? []) {
    const data = s.start_local.slice(0, 10);
    const dzien = `${DNI[weekdayOf(data)]} ${data.slice(8, 10)}.${data.slice(5, 7)}`;
    const bieg = s.type === "run";
    const km = Array.isArray(s.runs) ? s.runs[0]?.distance_km : s.runs?.distance_km;
    elementySportu.push({
      title: s.title,
      meta: bieg && typeof km === "number" ? `${dzien} · ${formatKm(km)} km` : dzien,
      href: bieg
        ? `/sport?miesiac=${data.slice(0, 7)}&bieg=${s.id}`
        : s.type === "other"
          ? `/sport?miesiac=${data.slice(0, 7)}&wybrany=s:${s.id}`
          : `/sport/trening/${s.id}`,
    });
  }
  for (const t of szablonyWynik.data ?? []) {
    const ile = t.workout_template_items?.[0]?.count ?? 0;
    const slowo = ile === 1 ? "ćwiczenie" : ile % 10 >= 2 && ile % 10 <= 4 && (ile % 100 < 12 || ile % 100 > 14) ? "ćwiczenia" : "ćwiczeń";
    elementySportu.push({
      title: `Szablon ${t.name}`,
      meta: `trening siłowy · ${ile} ${slowo}`,
      href: `/sport/szablony/${t.id}`,
    });
  }
  for (const c of cwiczeniaWynik.data ?? []) {
    elementySportu.push({ title: c.name, meta: "ćwiczenie · historia i rekordy", href: `/sport/cwiczenia/${c.id}` });
  }
  if (elementySportu.length > 0) grupy.push({ title: "Sport", items: elementySportu });

  // ---------- Nawyki: bieżąca seria ----------
  if (nawykiWiersze.length > 0) {
    const harmonogramy = nawykiWiersze.flatMap((n) => n.habit_schedules ?? []);
    const nawyki = mapHabits(nawykiWiersze, harmonogramy);
    const odhaczenia: Checks = new Map();
    for (const o of odhaczeniaWynik.data ?? []) {
      const dni = odhaczenia.get(o.habit_id) ?? new Set<string>();
      dni.add(o.date);
      odhaczenia.set(o.habit_id, dni);
    }
    grupy.push({
      title: "Nawyki i sen",
      items: nawyki.map((n) => {
        const seria = currentStreak(n, odhaczenia, dzis, weekStart);
        const meta =
          seria.unit === "weeks"
            ? `seria ${seria.value} tyg.`
            : `seria ${seria.value} ${seria.value === 1 ? "dzień" : "dni"}`;
        return { title: n.name, meta, href: `/nawyki/${n.id}` };
      }),
    });
  }

  // ---------- Nauka: książki po tytule i autorze, kursy po nazwie ----------
  const elementyNauki: SearchItem[] = [
    ...(ksiazkiWynik.data ?? []).map((k) => ({
      title: k.title,
      meta: [k.author, BOOK_STATUS[k.status as BookStatus].label].filter(Boolean).join(" · "),
      href: "/nauka",
    })),
    ...(kursyWynik.data ?? []).map((k) => ({
      title: k.title,
      meta: `${k.platform} · ${COURSE_STATUS[k.status as Course["status"]]}`,
      href: `/nauka/kursy?kurs=${k.id}`,
    })),
  ];
  if (elementyNauki.length > 0) grupy.push({ title: "Nauka", items: elementyNauki });

  // ---------- Projekty: projekty i otwarte zadania ----------
  const elementyProjektow: SearchItem[] = [
    ...(projektyWynik.data ?? []).map((p) => ({
      title: p.title,
      meta: `${p.project_areas.name} · ${PROJECT_STATUS[p.status as ProjectStatus]}`,
      href: `/projekty/${p.id}`,
    })),
    ...(zadaniaWynik.data ?? []).map((z) => ({
      title: z.title,
      meta: `zadanie · ${z.projects.title}`,
      href: `/projekty/${z.projects.id}?zadanie=${z.id}`,
    })),
  ];
  if (elementyProjektow.length > 0) grupy.push({ title: "Projekty", items: elementyProjektow });

  // ---------- Podróże: wyjazdy, punkty planu i rezerwacje ----------
  const elementyPodrozy: SearchItem[] = [
    ...(wyjazdyWynik.data ?? []).map((w) => ({
      title: w.title,
      meta: `${rangeText(w.start_date, w.end_date, true)} · ${whenText({ start: w.start_date, end: w.end_date }, dzis)}`,
      href: `/podroze/${w.id}`,
    })),
    ...(punktyWynik.data ?? []).map((p) => ({
      title: p.title,
      meta: `punkt planu · ${p.trips.title}, dzień ${p.day}`,
      href: `/podroze/${p.trips.id}`,
    })),
    ...(rezerwacjeWynik.data ?? []).map((r) => ({
      title: r.title,
      meta: ["rezerwacja", r.trips.title, r.code].filter(Boolean).join(" · "),
      href: `/podroze/${r.trips.id}`,
    })),
  ];
  if (elementyPodrozy.length > 0) grupy.push({ title: "Podróże", items: elementyPodrozy });

  // ---------- Odżywianie: przepisy ----------
  const elementyOdzywiania: SearchItem[] = (przepisyWynik.data ?? []).map((p) => ({
    title: p.name,
    meta: `${mealOf(p.meal as Meal).label} · ${p.time_min} min`,
    href: `/odzywianie/przepisy?przepis=${p.id}`,
  }));
  if (elementyOdzywiania.length > 0) grupy.push({ title: "Odżywianie", items: elementyOdzywiania });

  // Moduł usunięty z konta znika też z wyników; limity zapytań zostają, bo to rzadki przypadek
  return { ok: true, groups: withoutRemovedModules(grupy, await loadModules(supabase, user.id)) };
}
