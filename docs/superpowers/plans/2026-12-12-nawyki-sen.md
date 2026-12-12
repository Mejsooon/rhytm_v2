# Nawyki i sen — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pulpit, szczegóły, archiwum i okna nawyków oraz snu w wyglądzie „Rhytm Data Design”, z nawykiem jako zadaniem w bloku o jednym wspólnym stanie.

**Architecture:** Najpierw migracja, model z jedną czystą funkcją pozycji w bloku i akcje serwera, potem ekrany nawyków, na końcu Kalendarz i Dziś. Pozycje nawyków w blokach liczą się przy wyświetlaniu z nawyków i odhaczeń; lista `tasks` zostaje tylko z prawdziwymi zadaniami.

**Tech Stack:** Next.js 16, React 19, Supabase, Tailwind 4, shadcn (`src/components/ui`), sonner, Vitest, Playwright, pgTAP.

**Spec:** `docs/superpowers/specs/2026-12-12-nawyki-sen-design.md`. Wygrywa z makietą i z tym planem. Makiety: `docs/design/mockups/CMHabits.dc.html`, `CMHabitDetail.dc.html`, `CMHabitsArchive.dc.html`.

## Global Constraints

- Praca tylko w worktree `.claude/worktrees/nawyki`, gałąź `feat/nawyki-data-design`. Głównego folderu nie ruszać, bez `git stash`.
- Tylko laptop (≥ 800 px). Teksty i komentarze po polsku, teksty z makiet kopiowane dokładnie. Kod płaski. W SQL aliasy z `AS`.
- Wykonawca czyta markup, style i skrypt swojej makiety (klasa `Component` na końcu pliku), nie tylko zrzut. Interakcje klika w `CMHabits`, nie w małych wariantach.
- Styl wzorować na `src/features/sport/*` i `src/features/today/*`: klasa `kk`, panele 12 px, `Znaczek` z `sport-readouts.tsx`, `NumberTicker`, kontrolki `src/components/ui`. Animacje z `globals.css` (`rh-rise`, `rh-pop`, `rh-mnin`, `rh-grow`); nowe tylko, gdy brakuje. Wszystkie wyłączone przy `prefers-reduced-motion`.
- Limit 5 nawyków na Dziś; limit Free 10 (`LIMITS.habits`), nigdy 8 z makiety.
- Bez danych „—”, bez porównania nie ma znaczka.
- Id nawyku nigdy nie trafia do akcji z `features/tasks` ani do list zadań w akcjach Dziś.
- Dni i godziny wg profilu: początek tygodnia, 12/24 h (`formatClockTime`).
- Toasty przez sonner, 6 s z „Cofnij”; usuwanie z tabeli 5 s przez `useDeferredDelete`.
- Stare testy ekranu kasować w zadaniu, które ten ekran wymienia. Nowe tylko na zachowanie, bez asercji na klasy CSS.
- Wygląd: zrzut 1440 px obok makiety na tymczasowej stronie `src/app/dev/…` z danymi przykładowymi i atrapami zmiennych; strona znika przed commitem. Nie czytać `.env*`.
- Przed commitem zielone `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`. Commit tylko własnych plików. Trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` i `Claude-Session: claude://claude.ai/epitaxy/local_75e9c1e6-034e-419f-b3b5-0027eff2a977`.
- Migrację puszcza tylko Mejson.

## Review Focus

1. Ten sam nawyk kliknięty szybko w tabeli, a potem na osi, zanim wróci pierwszy zapis: zostaje stan po ostatnim kliknięciu (Task 6).
2. Nawyk dodany dziś i konto z jednym wpisem snu: żadnych `NaN`, dzielenia przez zero ani fałszywego spadku (Task 4).
3. Blok nawyku zmieniony dwa razy jednego dnia: powiązania się nie nakładają, „Cofnij” przywraca poprzednie (Task 3).
4. Zaśnięcie po północy (00:40–08:10): sen leży na osi w dzisiejszym dniu, a długość się zgadza (Task 4).
5. Przywrócenie z archiwum i „Cofnij” tego samego dnia: wraca pierwotna data archiwizacji, a seria się nie zrywa (Task 3).

## Pliki

| Plik (`src/features/habits/`) | Rola po zmianie |
|---|---|
| `model.ts` | typy (ikona, kolor, powiązania), serie, skuteczność, `TODAY_LIMIT` |
| `habit-icon.tsx` (nowy) | 10 ikon i 5 kolorów z makiety, kafelek ikony |
| `block-items.ts` (nowy) | nawyki w wystąpieniach bloków, serie do wyboru |
| `overview-model.ts`, `insight.ts` (nowe) | liczby pulpitu, oś dnia, wniosek |
| `sleep.ts` | zakresy 7/14/30, wpis nocy |
| `load-habits.ts` | loadery pulpitu, szczegółów i nawyków z bloków |
| `actions.ts`, `schemas.ts` | zapis, limit 5, powiązania, notatki do dnia, cofanie |
| `habits-view.tsx` | stan ekranu i okna |
| `habits-readouts.tsx`, `habits-day-axis.tsx`, `habits-side.tsx`, `sleep-panel.tsx`, `habits-empty.tsx` (nowe), `habits-table.tsx`, `habit-heatmap.tsx` | części pulpitu |
| `habit-dialog.tsx`, `sleep-dialog.tsx`, `delete-habit-dialog.tsx` | okna |
| `habit-detail.tsx`, `habit-month.tsx`, `habit-day-panel.tsx` (nowy), `habit-notes.tsx` | szczegóły |
| `habits-archive.tsx` | archiwum |

Znikają z ostatnim użytkownikiem: `habits-kpis.tsx`, `sleep-card.tsx`, `chart-tooltip.tsx`, a z `model.ts` `habitsKpis`, `habitColor`, `HABIT_COLORS`, `last30Comparison` (jeśli nikt jej nie używa).

---

### Task 1: Migracja

**Files:** Create `supabase/migrations/20261220100000_nawyki_data_design.sql`, `supabase/tests/nawyki_data_design.test.sql`; Modify `src/types/database.ts`, `src/app/api/eksport/route.ts` i jego test.

**Produces:** `habits.icon`, `habits.color`, `sleep_logs.wakeups`, tabela `habit_blocks`, nowe `split_block_series`.

- [ ] Kolumny i tabela:

```sql
alter table public.habits
  add column icon text not null default 'act'
    check (icon in ('act', 'water', 'book', 'pill', 'phone', 'cookie', 'moon', 'leaf', 'pen', 'sun')),
  add column color text not null default 'szalwia'
    check (color in ('szalwia', 'oliwka', 'piasek', 'grafit', 'lupek'));
alter table public.sleep_logs add column wakeups smallint check (wakeups between 0 and 9);

create table public.habit_blocks (
  habit_id uuid not null references public.habits (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  block_id uuid not null references public.blocks (id) on delete cascade,
  valid_from date not null,
  valid_to date check (valid_to >= valid_from),
  primary key (habit_id, valid_from)
);
create index habit_blocks_user_id_idx on public.habit_blocks (user_id);
create index habit_blocks_block_id_idx on public.habit_blocks (block_id);
```

- [ ] RLS i granty jak `habit_progress` w `20261205100000_nawyki_v2.sql`; insert i update wymagają własnego nawyku **i** własnego bloku (`exists` po obu tabelach).
- [ ] `create or replace function public.split_block_series` z pełnym obecnym ciałem (`20261126100000_tasks_only_in_blocks.sql`) i tym fragmentem zaraz po `returning id into v_new_id`, czyli zanim stara seria może zniknąć:

```sql
  -- Nawyki w bloku: powiązanie do p_from - 1 zostaje przy starej serii, od p_from przechodzi na nową
  if v_recurrence is not null then
    insert into public.habit_blocks (habit_id, user_id, block_id, valid_from, valid_to)
    select hb.habit_id, hb.user_id, v_new_id, p_from, hb.valid_to
    from public.habit_blocks as hb
    where hb.block_id = p_block_id and hb.valid_from < p_from
      and (hb.valid_to is null or hb.valid_to >= p_from);
    update public.habit_blocks as hb set block_id = v_new_id
    where hb.block_id = p_block_id and hb.valid_from >= p_from;
  else
    delete from public.habit_blocks as hb
    where hb.block_id = p_block_id and hb.valid_from >= p_from;
  end if;
  update public.habit_blocks as hb set valid_to = p_from - 1
  where hb.block_id = p_block_id and hb.valid_from < p_from
    and (hb.valid_to is null or hb.valid_to >= p_from);
```

  Ścieżka `p_delete` bez zmian. Zachować `revoke`/`grant` funkcji.
- [ ] Wyzwalacz `blocks_unlink_habits` (`after update of recurrence on public.blocks`, gdy `old.recurrence is not null and new.recurrence is null`) kasuje wiersze `habit_blocks` tego bloku; `security invoker`, `search_path = ''`.
- [ ] pgTAP (wzór `nawyki_v2.test.sql`): domyślne `act`/`szalwia`; zła ikona, zły kolor i `wakeups = 10` → `23514`; użytkownik B nie czyta i nie tworzy powiązań A; własny nawyk z cudzym blokiem → `42501`; podział od przyszłej daty daje dwa powiązania stykające się na `p_from`; podział od daty sprzed `valid_from` przepina istniejące; usunięcie „ten i następne” nie rusza powiązania; podział z `recurrence: null` zamyka bez nowego; zmiana serii w blok jednorazowy kasuje; usunięcie bloku i nawyku kasuje.
- [ ] Typy `Row/Insert/Update` w `database.ts`, `["habit_blocks", ["habit_id", "valid_from"], "*"]` w eksporcie, atrapy testów uzupełnione. Commit `feat(nawyki): migracja — ikona, kolor, pobudki, nawyk w bloku`.

### Task 2: Model, pozycje w bloku i loadery

**Files:** Create `block-items.ts`, `block-items.test.ts`, `habit-icon.tsx`; Modify `model.ts`, `load-habits.ts`, `src/features/today/{load-today,today-habits,free-day}.ts(x)`, `src/components/shell/load-sidebar.ts`, `src/features/search/*` (tylko sygnatury); testy `load-habits.test.ts`, `load-today.test.ts`.

**Produces:**

```ts
// model.ts
export type HabitIconKey = "act" | "water" | "book" | "pill" | "phone" | "cookie" | "moon" | "leaf" | "pen" | "sun";
export type HabitColorKey = "szalwia" | "oliwka" | "piasek" | "grafit" | "lupek";
export type HabitLink = { blockId: string; from: IsoDate; to: IsoDate | null };
// Habit zyskuje: icon: HabitIconKey; color: HabitColorKey; links: HabitLink[] (rosnąco po from)
export const TODAY_LIMIT = 5;
export function linkOn(habit: Habit, date: IsoDate): HabitLink | null;
// habit-icon.tsx
export const HABIT_ICONS: { key: HabitIconKey; label: string; d: string }[];   // ICL i ICON z makiety
export const HABIT_PALETTE: { key: HabitColorKey; label: string; bg: string; fg: string; dot: string }[]; // HC i COLS
export function HabitIcon(p: { icon: HabitIconKey; color: HabitColorKey; size?: "sm" | "lg" }): JSX.Element;
// block-items.ts
export type HabitBlockItem = { habit: Habit; date: IsoDate; done: boolean; canToggle: boolean };
export function habitItemsByOccurrence(i: { occurrences: Occurrence[]; habits: Habit[]; checks: Checks; today: IsoDate; weekStart: "mon" | "sun" }): Map<string /* Occurrence.key */, HabitBlockItem[]>;
export type BlockSeries = { id: string; title: string; startMin: number; durationMin: number; color: string | null; weekdays: number[] };
export function activeSeries(blocks: BlockRow[], categories: CategoryRow[], today: IsoDate): BlockSeries[]; // recurrence ≠ null i until puste albo ≥ dziś, po startMin
// load-habits.ts
export type HabitQty = { habitId: string; date: IsoDate; qty: number };
export async function loadProgress(supabase, userId: string, f: { from: IsoDate; to: IsoDate } | { habitId: string }): Promise<HabitQty[]>;
export type BlockHabits = { habits: Habit[]; checks: Checks; progress: HabitQty[] };
export async function loadBlockHabits(supabase, userId: string, range: { from: IsoDate; to: IsoDate }): Promise<BlockHabits>; // tylko nawyki z powiązaniem, odhaczenia z całych tygodni zakresu
// HabitsPageData: progress: HabitQty[] (7 dni), series: BlockSeries[], habitPushOn: boolean; HabitDetailData: progress całej historii zamiast partialDays
// sleep.ts: SleepLog zyskuje wakeups: number | null (mapSleepLogs)
```

Reguły `habitItemsByOccurrence` (spec, „Nawyk w bloku” 2–3):
- `date` pozycji = `occurrence.date` (dzień wyświetlany); powiązanie i harmonogram sprawdzane dla tego dnia.
- `daily`/`weekdays`: tylko `isPlanned`. `times_per_week`: dni < dziś zawsze; dziś i później dopóki odhaczeń w tygodniu < cel, oraz zawsze, gdy ten dzień jest odhaczony. `paused`: nigdy.
- Dwa wystąpienia bloku tego samego dnia: tylko to, którego data z klucza równa się `date`; gdy żadne, pierwsze po `startMin`.
- `canToggle` = `canCheck(...)` albo `done`, nigdy przyszłość.

- [ ] Testy: `"przeniesione na dzień spoza planu nie ma nawyku"`, `"dwa wystąpienia jednego dnia: nawyk tylko w rodzimym"`, `"X/tydz. znika dziś po spełnieniu celu, a w poniedziałek zostaje"`, `"powiązanie zamknięte wczoraj nie działa dziś"`, `"archiwum chowa nawyk"`, `"przyszły dzień zablokowany"`.
- [ ] Testy `activeSeries`: pomija jednorazowe i zakończone, sortuje. Test loadera: `"ilości z 7 dni mają daty"`, `"loadBlockHabits bez powiązań nie pyta o odhaczenia"`.
- [ ] `mapHabits(habitRows, scheduleRows, linkRows = [])`; wszystkie obecne miejsca dalej działają. Dotychczasowi odbiorcy `progress` filtrują też po dacie, a stary ekran szczegółów bierze dni częściowe z `progress`. Commit `feat(nawyki): model ikon, powiązań i pozycji w bloku`.

### Task 3: Akcje

**Files:** Modify `actions.ts`, `schemas.ts`, `src/features/today/quick-add-dialog.tsx`; testy `actions.test.ts`, `schemas.test.ts`, `quick-add-dialog.test.tsx`.

**Consumes:** typy z Task 2. **Produces:**

```ts
// HabitInput zyskuje icon?, color?, blockId?: string | null; undefined = nie ruszaj
export type HabitUndo = { input: HabitInput; links: HabitLink[] };
export async function createHabit(input: HabitInput, o?: { fitToday?: boolean }): Promise<ActionResult & { id?: string; hiddenFromToday?: boolean }>;
export async function updateHabit(id: string, input: HabitInput): Promise<ActionResult & { undo?: HabitUndo }>;
export async function undoHabitEdit(id: string, undo: HabitUndo): Promise<ActionResult>;
export async function setHabitReminder(id: string, remindAt: string | null): Promise<ActionResult>;
export async function setHabitArchived(id: string, archived: boolean, o?: { fitToday?: boolean; showOnToday?: boolean }): Promise<ActionResult & { hiddenFromToday?: boolean }>;
export async function addHabitNote(habitId: string, date: IsoDate, text: string): Promise<ActionResult & { id?: string }>;
export async function deleteHabitNote(id: string): Promise<ActionResult>;
export async function deleteSleepLog(date: IsoDate): Promise<ActionResult>;
// SleepInput zyskuje wakeups?: number | null (undefined = nie ruszaj)
```

Reguły:
- **Limit 5:** liczą się aktywne nawyki z `show_on_today`, bez edytowanego. Pełna lista → `"Na Dziś jest już 5 z 5 nawyków. Wyłącz któryś, żeby dodać ten."`; z `fitToday` zapis z `show_on_today = false` i `hiddenFromToday: true`. `updateHabit` sprawdza tylko zmianę `false → true`.
- **Zmiana bloku od dziś:** skasuj powiązania z `valid_from ≥ dziś`, trwające zamknij na wczoraj, wstaw nowe od dziś (przy `null` bez wstawiania). Ten sam blok = bez zmian. Blok musi być własny i powtarzalny.
- `undoHabitEdit` przechodzi przez tę samą walidację i podmienia powiązania nawyku na podane co do daty.
- **Archiwizacja w dniu przywrócenia:** gdy wersja sprzed dziś jest `paused`, skasuj dzisiejszą wersję zamiast dopisywać nową pauzę. „Cofnij” po archiwizacji nigdy nie używa `fitToday`.
- Notatka: data ≤ dziś i nie przed pierwszym `valid_from`.
- `SLEEP_TAGS` dostaje „Późny posiłek”; podpisy w `TAG_LABELS` (`"Kawa po 16"` → „Kawa po 16:00”, `"Trening"` → „Trening wieczorem”).
- Szybkie dodawanie: sen przekazuje `wakeups` istniejącego wpisu, bez rzutowania `as Parameters<…>`; nawyk idzie z `fitToday`, a toast mówi „Bez ekranu Dziś: jest tam już 5 nawyków.”.
- `revalidateHabits` dochodzi `/kalendarz`; akcje kalendarza i zadań, które odświeżają tylko `/kalendarz`, dostają `/dzis` i `/nawyki`.

- [ ] Testy: limit (dodanie, `false → true`, edycja przy 7 już pokazywanych przechodzi, `fitToday`), `"dwie zmiany bloku jednego dnia nie nakładają powiązań"`, `"cofnięcie edycji przywraca datę powiązania"`, `"cudzy albo jednorazowy blok odrzucony"`, `"przywróć i cofnij tego samego dnia zostawia pierwotną pauzę"`, `"pominięte wakeups nie trafia do zapisu"`, `"szybki sen zachowuje pobudki"`, notatka z przyszłości odrzucona.
- [ ] Commit `feat(nawyki): akcje — limit na Dziś, blok, notatki do dnia, cofanie`.

### Task 4: Liczby pulpitu i wniosek

**Files:** Create `overview-model.ts`, `insight.ts` i testy; Modify `sleep.ts`, `sleep.test.ts`.

**Produces:**

```ts
export type HabitRange = 7 | 14 | 30;
export type HabitReadout = { k: string; v: string; u: string; note: string; sub: string; bar?: number; tri?: { dir: "up" | "dn"; h: string; d: string }; tip: { rows: { k: string; v: string }[]; note: string } };
export function habitReadouts(i: { habits: Habit[]; checks: Checks; sleepLogs: SleepLog[]; today: IsoDate; nowMin: number; weekStart: "mon" | "sun"; clock: "24" | "12"; range: HabitRange; goalMin: number }): HabitReadout[]; // 6, kolejność z makiety
export type AxisHabit = { habit: Habit; done: boolean; min: number | null; late: boolean; lane: number; end: boolean };
export function dayAxis(i: { habits: Habit[]; checks: Checks; sleep: SleepLog | null; bedtime: string; today: IsoDate; nowMin: number; weekStart: "mon" | "sun" }): { allDay: AxisHabit[]; timed: AxisHabit[]; sleepFrom: number | null; sleepTo: number | null; planFrom: number };
export function dueToday(habit: Habit, checks: Checks, today: IsoDate, weekStart: "mon" | "sun"): boolean;
// insight.ts
export type SleepInsight = { state: "collecting"; nights: number } | { state: "none" } | { state: "ready"; habit: Habit; withMin: number; withoutMin: number; withN: number; withoutN: number; diffMin: number; nights: number };
export function sleepInsight(habits: Habit[], checks: Checks, logs: SleepLog[], today: IsoDate): SleepInsight;
// sleep.ts: sleepStats, sleepTimeBars, sleepSummary przyjmują HabitRange
export function nightLog(logs: SleepLog[], date: IsoDate): SleepLog | null;
```

Reguły: spec, „Zachowania…” 1–6. Oś od 22:00 wczoraj (−120) do 24:00 (1440); dwa nawyki bliżej niż 150 min zajmują kolejne poziomy; `end` od 62% szerokości; `late` = godzina minęła i nieodhaczony. `dueToday`: zaplanowany dziś, a X/tydz. gdy cel tygodnia niespełniony albo dziś odhaczony. Wniosek: odhaczenie dnia D łączy się z wpisem snu o dacie D+1, tylko dni, w których nawyk był w planie albo odhaczony.

- [ ] Testy: każda z 6 liczb na danych makiety; `"konto z nawykiem dodanym dziś"` i `"jeden wpis snu"` bez `NaN` i bez znaczka; `"spadek tygodnia dopiero po odhaczeniu dzisiejszego planu"`; `"brak wpisu z dziś daje —, nie starszą noc"`; `"sen 00:40–08:10 leży od 40 do 490"`; `"sen 23:40–07:20 leży od −20 do 440"`; progi wniosku: 9 nocy, 2 noce w grupie, 9 min różnicy, remis wygrywa pierwszy.
- [ ] Commit `feat(nawyki): liczby pulpitu, oś dnia i wniosek`.

### Task 5: Okna nawyku i snu

**Files:** Modify `habit-dialog.tsx`, `sleep-dialog.tsx`, `src/features/today/today-add.tsx`; zastąpić `habit-dialog.test.tsx`, `sleep-dialog.test.tsx`.

**Produces:** `HabitDialog` z propami `series: BlockSeries[]`, `archived: { id: string; name: string; note: string }[]`, `preset?: { name: string; icon: HabitIconKey; color: HabitColorKey }`, `naDzisTeraz`; `SleepDialog` z `date`, `logs`, `goalMin`, `today`. Oba same pokazują toast z „Cofnij”.

- [ ] Nawyk wg `CMHabits` l. 1090–1132: ikona, kolor, cel, harmonogram, „W planie dnia” z blokami, przypomnienie, „Pokazuj na ekranie Dziś” z limitem, podgląd, stopka „Dziś (wtorek) już w planie” / „Pierwszy raz: …”. Dodanie: „Cofnij” usuwa nawyk. Edycja: „Cofnij” = `undoHabitEdit`. Nazwa z archiwum → „Przywróć z historią”. Bez serii bloków: tekst i link do Kalendarza. Powiązanie z serią, której nie ma już w `series`, otwiera okno na „Osobno na liście” z dopiskiem, że blok się skończył. Blok spoza dni nawyku: podpis „W pozostałe dni nawyk jest tylko na liście.”.
- [ ] Sen wg l. 1134–1161: trzy noce (albo noc z `date`, gdy starsza, jako czwarty przycisk), ±15 min, łuk, 7 słupków, samopoczucie (Fatalnie…Świetnie), czynniki, pobudki, notatka. Zmiana nocy wczytuje jej wpis (obecne `zmienDate`). „Cofnij” przywraca poprzedni wpis albo go usuwa.
- [ ] Testy: puste pole nazwy i brak dni blokują zapis z komunikatem; szósty nawyk nie włącza przełącznika Dziś; nazwa z archiwum proponuje przywrócenie; zmiana nocy ładuje zapisany wpis i nie gubi notatki; `"Cofnij po pierwszym wpisie snu usuwa go"`; godzina `25:00` blokuje zapis.
- [ ] Porównanie z makietą. Commit `feat(nawyki): okna nawyku i snu wg makiet`.

### Task 6: Góra pulpitu i tabela

**Files:** Create `habits-readouts.tsx`, `habits-day-axis.tsx`; Modify `habits-view.tsx`, `habits-table.tsx`, `use-habits-store.ts`, `src/app/(app)/nawyki/page.tsx`; zastąpić `habits-view.test.tsx`, `habits-table.test.tsx`.

- [ ] Nagłówek (l. 956–964): dzwonek, Archiwum z liczbą, „Wpis snu”, „Dodaj nawyk”, zakres 7/14/30 (domyślnie 14). `?nowy=nawyk|sen` i `?tab=sen` działają jak dotąd.
- [ ] Odczyt z dymkami (l. 988–997): dymek na karcie po najechaniu i fokusie, znika, gdy otwarty jest dymek znaczka; ostatni otwiera się w lewo.
- [ ] Oś dnia (l. 999–1016) z `dayAxis`, „teraz” odświeżane co minutę; nawyk ilościowy otwiera `HabitQtyPopover`.
- [ ] Tabela (l. 1020–1041): zakładki Wszystkie / Na dziś / Do zrobienia, pole na dziś, 7 klikalnych dni, seria, skuteczność, menu. Miniony dzień i pole dają toast z „Cofnij”, dzisiejszy kwadrat nie. Odbicie kwadratu jak `.wd.pop` także po kliknięciu w pole i oś. „Cofnij” przy ilości przywraca poprzednią ilość (`setHabitProgress`).
- [ ] Menu: Szczegóły, Edytuj, Przypnij, Archiwizuj, Usuń (bez pytania, `useDeferredDelete` 5 s; usuwany znika też z osi i liczb).
- [ ] Testy: `"klik w tabeli i zaraz na osi zostawia stan ostatniego kliknięcia"`, `"miniony dzień: Cofnij przywraca"`, `"Cofnij po usunięciu nie woła deleteHabit"`, `"częściowa ilość z wczoraj pokazuje się w okienku i wraca po Cofnij"`, `"dzień poza planem nie reaguje"`.
- [ ] Porównanie z makietą. Commit `feat(nawyki): odczyt, oś dnia i tabela wg makiety`.

### Task 7: Historia, noc, wniosek, sen i pusty stan

**Files:** Create `habits-side.tsx`, `sleep-panel.tsx`, `habits-empty.tsx`; Modify `habit-heatmap.tsx`, `habits-view.tsx`; usunąć `sleep-card.tsx`, `habits-kpis.tsx`, `chart-tooltip.tsx` i stare testy (`sleep-card`, `habit-heatmap`), `habitsKpis` z testami.

- [ ] Historia (l. 1043–1052): 26 tygodni z `heatmapWeeks`, „Wszystkie” + 3 nawyki (najpierw przypięte), reszta w menu „Więcej”.
- [ ] Ostatnia noc (l. 1055–1060) z pigułkami; bez wpisu z dziś „Zapisz sen”. „Nowy wpis” wg specu, punkt 9. `wakeups = null` nie daje pigułki.
- [ ] Wniosek (l. 1062–1068) ze stanami `collecting` („zbieramy dane 6/10”) i `none`; „Skąd to wiem?”. „Przypomnij o …” = `setHabitReminder` na porę snu − 30 min, z „Cofnij”; ukryty, gdy nawyk ma już tę godzinę; przy `habitPushOn = false` toast z przyciskiem do `/ustawienia/powiadomienia`.
- [ ] Sen (l. 1070–1080): długość / pora, linia celu i pory snu z profilu, dymek, klik w słupek (także pusty) otwiera tę noc.
- [ ] Pusty stan (l. 966–986) z pięcioma podpowiedziami jako `preset`; tylko gdy nie ma żadnego nawyku ani wpisu snu.
- [ ] Testy: klik w pusty słupek otwiera okno z tą datą; „Nowy wpis” przy zapisanej dzisiejszej nocy otwiera noc bez wpisu; „Cofnij” po „Przypomnij” przywraca starą godzinę; podpowiedź wypełnia okno.
- [ ] Porównanie z makietą (pełny ekran i pusty). Commit `feat(nawyki): historia, sen, wniosek i pusty stan`.

### Task 8: Szczegóły nawyku

**Files:** Create `habit-day-panel.tsx`; Modify `habit-detail.tsx`, `habit-month.tsx`, `habit-notes.tsx`, `delete-habit-dialog.tsx`, `model.ts` (`successRate(habit, checks, today, days: 7 | 30 | "all")` zamiast wyliczeń w komponencie; `successRate30` zostaje jako jej wywołanie); zastąpić `habit-detail.test.tsx`, `habit-month.test.tsx`.

- [ ] Wg `CMHabitDetail` l. 829–905: tytuł z plakietkami, zakres 7 dni / 30 dni / Od początku (zmienia tylko skuteczność i jej znaczek), 4 liczby, miesiąc z panelem dnia (domyślnie ostatni dzień z planu), notatki, następny raz z godziną bloku, 8 tygodni, oś harmonogramu z blokiem. Poprzedni miesiąc najwyżej do pierwszego `valid_from`.
- [ ] Panel dnia: Zrobione / Pominięte (X/tydz.: Niezrobione), przy ilości okienko ilości; „Cofnij” przywraca też częściową ilość. Notatka do dnia, „Usuń” z „Cofnij”; kilka starych notatek jednego dnia widać wszystkie, każdą z „Usuń”.
- [ ] Okno usuwania: liczba odhaczeń i notatek, zdanie o bloku tylko przy powiązaniu, „Archiwizuj” w stopce.
- [ ] Testy: zmiana dnia na Pominięte i „Cofnij”; pusta notatka daje „Wpisz treść notatki.”; usunięcie i cofnięcie notatki; przyszły dzień bez przełącznika; `successRate` dla trzech zakresów.
- [ ] Porównanie z makietą. Commit `feat(nawyki): szczegóły nawyku wg makiety`.

### Task 9: Archiwum

**Files:** Modify `habits-archive.tsx`, `src/app/(app)/nawyki/archiwum/page.tsx`; Create `habits-archive.test.tsx`; Modify `model.ts` (`weeksBefore(checks, habitId, date): number[]`, 12 tygodni po 7 dni przed archiwizacją).

- [ ] Wg `CMHabitsArchive` l. 722–772: 4 liczby (limit `x / 10`, na Pro bez paska i bez limitu; plan konta podaje strona przez `src/features/plan/load-plan.ts`), wyszukiwarka, tabela z inicjałami, 12 kwadratów, pusty stan, „Nic nie pasuje do …”.
- [ ] „Przywróć” z `fitToday` i „Cofnij” (`setHabitArchived(id, true, { showOnToday })`); pełny limit otwiera okno limitu i nic nie zmienia. „Usuń na zawsze” dopiero po zaznaczeniu „Rozumiem, historia zniknie”.
- [ ] Testy: szukanie; pełny limit zostawia wiersz; Cofnij po przywróceniu; przycisk usuwania zablokowany bez zgody; `weeksBefore` liczy 84 dni.
- [ ] Porównanie z makietą. Commit `feat(nawyki): archiwum wg makiety`.

### Task 10: Nawyk w bloku w Kalendarzu

**Files:** Modify `src/app/(app)/kalendarz/page.tsx`, `src/features/calendar/{load-calendar,calendar-view,block-popover,agenda-view}.ts(x)`, `src/features/today/status-model.ts`; testy `block-popover.test.tsx`, `agenda-view.test.tsx`, `status-model.test.ts`.

**Consumes:** `loadBlockHabits`, `habitItemsByOccurrence`. **Produces:**

```ts
// CalendarData: habits?: BlockHabits (wczytuje tylko strona /kalendarz)
// TodayBlock zyskuje habitsDone: number; habitsTotal: number; tasksDone/tasksTotal zostają dla prawdziwych zadań
// buildTodayBlocks(input & { habitItems?: Map<string, HabitBlockItem[]> })
// BlockPopover: habits: HabitBlockItem[]; progress: HabitQty[]; onToggleHabit(item: HabitBlockItem): void
```

- [ ] Dymek: nawyki pod zadaniami, ten sam wygląd i błysk, bez ×, nazwa linkuje do szczegółów, ilość w `HabitQtyPopover`, przyszłe zablokowane. „Brak zadań” tylko, gdy nie ma ani zadań, ani nawyków.
- [ ] Odhaczenie: zmiana `data.habits.checks` przez `applyOptimistic` i `setHabitCheck(habit.id, item.date, …)`, potem `router.refresh()` (pasek boczny). Postęp w Agendzie = zadania + nawyki.
- [ ] `occurrenceStatus` i `suggestion` dalej liczą tylko zadania.
- [ ] Testy: odhaczenie woła `setHabitCheck` z dniem wystąpienia, nie `toggleTask`; postęp 2/3 z nawykiem; `"nawyk nie zmienia statusu ani podpowiedzi bloku"`.
- [ ] Commit `feat(kalendarz): nawyki na liście zadań bloku`.

### Task 11: Nawyk w bloku na Dziś

**Files:** Modify `src/features/today/{load-today,today-view,day-flow,flow-model,finish-dialog,day-summary-dialog,use-today-store}.ts(x)`; testy `flow-model.test.ts`, `today-view.test.tsx`.

- [ ] `loadToday` dokłada powiązania do `habits` i ilości od wczoraj do dziś; `today-view` liczy `habitItemsByOccurrence` z optymistycznych `data.checks`, więc tabela i blok zmieniają się razem.
- [ ] `flowRows`: nawyk bez osobnego wiersza, tylko gdy jego pozycja jest w wystąpieniu z dzisiejszych wierszy; filtr kategorii, który zwija blok, nie przywraca wiersza.
- [ ] Rozwinięty blok pokazuje nawyki po zadaniach; `toggleHabit(habit.id, item.date)`, także w bloku z wczoraj.
- [ ] Automatyczna rutyna: ostatnia otwarta pozycja (zadanie albo nawyk) kończy blok, niezależnie od miejsca kliknięcia (blok, tabela); odznaczenie zdejmuje status. Pasek boczny poza zakresem.
- [ ] „Zakończ”: otwiera okno, gdy zostało zadanie albo nawyk; nawyki jako osobne wiersze do odhaczenia przez `toggleHabit`, poza licznikiem „Co z resztą?”. `FinishChoice` dostaje `checkedHabits: string[]`; „Cofnij” je odznacza. „Przenieś” bez zmian.
- [ ] Testy: `"odhaczenie w tabeli zmienia postęp bloku"`, `"wczorajszy blok odhacza wczoraj"`, `"zadania 2/2 i otwarty nawyk: Zakończ kończy blok bez błędu"`, `"ostatni nawyk kończy rutynę"`, `"nawyk wraca jako wiersz, gdy blok odwołano"`.
- [ ] Commit `feat(dzis): nawyki w blokach ze wspólnym stanem`.

### Task 12: e2e, zgodność z makietami, dokumentacja

**Files:** Modify `e2e/habits.spec.ts`, `e2e/helpers/nawyki.ts`, `e2e/{search,visual,today}.spec.ts` (selektory), `docs/superpowers/{stan-projektu,odlozone}.md`, `docs/superpowers/dziennik/2026-12-12.md` (albo plik z dnia wykonania), `docs/design/mockups/README.md` tylko przy zmianie listy.

- [ ] e2e: selektory pod nowe ekrany; nowy test `"nawyk w bloku odhaczony w Kalendarzu jest odhaczony w Nawykach"`; zapisy przez `poZapisie` albo `akcjaZapisu`.
- [ ] Przejście po wszystkich sześciu ekranach obok makiet w 1440 px, także dymki, menu, okna i animacje; różnice poprawione albo opisane w „Do decyzji”.
- [ ] Martwy kod usunięty (`rg` po nazwach z sekcji „Pliki”), brak `src/app/dev`.
- [ ] Dziennik, stan projektu, „Do decyzji” z kosztem pomyłki. Commit `docs(nawyki): dziennik, stan projektu, Do decyzji`.

Potem: przegląd całej gałęzi, poprawki, push, PR, zielone CI. Mejson dostaje polecenie `pnpm exec supabase db push --remote` i puszcza je przed scaleniem; po sprawdzeniu listy migracji czekamy na „scal do main”.
