# Dziś, część B — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Powłoka aplikacji (pasek boczny z przypiętymi nawykami, powiadomienia, pomoc, szybkie dodawanie nad każdym ekranem, Ctrl K z dzisiejszym kontekstem, komunikaty, błąd 500) według kanwy „Rhytm Data Design”.

**Architecture:** Zmiany w istniejących komponentach powłoki (`src/components/shell`, `src/features/{help,notifications,search}`), dwa nowe źródła danych wołane akcją serwera przy otwarciu okna (szybkie dodawanie, kontekst Ctrl K), poszerzony `loadSidebar` (seria i plan dnia przypiętych). Bez migracji.

**Tech Stack:** Next.js 16 (cacheComponents), React 19, Supabase, shadcn (`src/components/ui`), Sonner, lucide-react, Vitest (grupy `logika` / `ekrany`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-dzis-czesc-b-design.md` — wykonawca czyta spec i makiety (`docs/design/mockups/CMPanel*.dc.html`, `CMTodayFlow`, `CMFeedback`, `CMServerError`; także skrypty i style, nie tylko znaczniki).

## Global Constraints

- Teksty UI i komentarze po polsku; kod płaski, bez funkcji pomocniczych skaczących po plikach; w SQL aliasy z `AS`.
- Bez migracji (wszystko, czego trzeba, jest w bazie).
- Testy: stare testy wyglądu (`*.test.tsx` sprawdzające klasy, kolejność, dokładne teksty pomocnicze) usuwamy, gdy ekran się zmienia; nowe testy tylko na zachowania. Testy logiki (`*.test.ts`) zostają i są poprawiane. e2e zmieniamy tylko w selektorach.
- Bez skrótów Ctrl ⇧ B / Ctrl ⇧ R w webie (dopiero Electron).
- Offline bez kolejki: tekst „Jesteś offline. Zmiany nie zapiszą się, dopóki nie wróci internet.” zostaje.
- Toasty 6 s (`duration: 6000`) jak na Dziś.
- Nic udającego dane: bez „Status usług”, bez przykładowych wpisów, liczniki liczone.
- Przed commitem: `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` zielone; commit z trailerem z CLAUDE.md.

## Review Focus

1. Odhaczenie przypiętego nawyku w pasku, gdy ten sam nawyk jest na ekranie Dziś/Nawyki: oba miejsca pokazują ten sam stan po zapisie i po „Cofnij” (Zadanie 1: test „odhaczenie odświeża trasę”).
2. Szybkie dodawanie otwarte na Dziś: nie może otworzyć się dwa razy (stare okno ekranu Dziś + nowe w powłoce) (Zadanie 4: test „Ctrl ⇧ K na /dzis otwiera jedno okno”).
3. Ctrl K otwarty, gdy akcja kontekstu zawiedzie: okno działa dalej, akcje i wyszukiwanie po frazie dostępne (Zadanie 5: test „błąd kontekstu nie blokuje akcji”).
4. Przypięty nawyk zarchiwizowany albo bez planu na dziś: nie znika z grupy bez powodu, checkbox wyłączony zamiast wywołać błąd zapisu (Zadanie 1: test logiki `scheduledToday: false`).
5. Strona 500, gdy `retry` znowu rzuca: licznik prób rośnie, przyciski dalej działają (Zadanie 7: test „druga nieudana próba zwiększa licznik”).

---

### Task 1: Przypięte nawyki w pasku bocznym

**Files:**
- Modify: `src/components/shell/load-sidebar.ts` (typ `SidebarData.pinned`, odczyt odhaczeń, seria)
- Modify: `src/components/shell/app-sidebar.tsx` (grupa „Przypięte nawyki”: miejsce, licznik, wiersz, pusty stan, odhaczanie)
- Test: `src/components/shell/load-sidebar.test.ts`, `src/components/shell/app-sidebar.test.tsx`

**Interfaces:**
- Produces: `SidebarData["pinned"]` = `{ id: string; name: string; streak: number; doneToday: boolean; scheduledToday: boolean }[]` (zamiast `percent`) oraz `SidebarData.hasHabits: boolean` (są aktywne nawyki; pusty stan grupy pokazuje się, gdy `hasHabits && pinned.length === 0`).
- Consumes: `setHabitCheck(habitId, date, done)` z `src/features/habits/actions.ts`, `currentStreak(habit, checks, today, weekStart)` i `dayStats` z `habits/model.ts`.

- [ ] **Step 1: Testy logiki w `load-sidebar.test.ts`** (zastąp testy `percent`):
  - `"przypięty nawyk: seria z odhaczeń sprzed miesiąca"` — odhaczenia od 40 dni wstecz do wczoraj, dziś nie → `streak` równy wynikowi `currentStreak` (oczekiwane `40` dla nawyku codziennego), `doneToday: false`, `scheduledToday: true`;
  - `"nawyk spoza planu na dziś ma scheduledToday: false"` — nawyk tylko w weekendy, dziś środa;
  - `"bez przypiętych, z aktywnymi nawykami: pinned [] i hasHabits true"`.
- [ ] **Step 2:** `pnpm -s vitest run src/components/shell/load-sidebar.test.ts` → FAIL.
- [ ] **Step 3: `loadSidebar`** — odczyt `habit_checks` od `addDays(today, -366)` tylko dla id przypiętych (drugie zapytanie albo filtr `in`), licznik `counts.nawyki` dalej z dzisiejszych odhaczeń; `streak` = `currentStreak(...).value` (jednostka tygodni nie dotyczy paska — gdy `unit === "weeks"`, pokazujemy wartość i tak, opis „tyg.” w UI); `weekStart` z profilu. Zostaw komentarz `shortcut:` o limicie 1000 wierszy.
- [ ] **Step 4:** test logiki → PASS.
- [ ] **Step 5: Testy zachowania w `app-sidebar.test.tsx`** (usuń testy `%` i wyglądu grupy):
  - `"klik w checkbox przypiętego wywołuje setHabitCheck(id, dziś, true) i toast z Cofnij; Cofnij wywołuje setHabitCheck(id, dziś, false)"`;
  - `"nawyk spoza planu: checkbox wyłączony"` (`toBeDisabled()`);
  - `"licznik grupy pokazuje odhaczone/zaplanowane dziś"` — dwa przypięte zaplanowane, jeden zrobiony → nagłówek zawiera `1/2`;
  - `"pusty stan, gdy nic nieprzypięte"` → tekst „Przypnij nawyk z menu ⋯ w tabeli, żeby odhaczać go stąd.”;
  - `"odhaczenie odświeża trasę"` → `router.refresh` wywołany po udanym zapisie.
- [ ] **Step 6: UI** wg `CMTodayFlow` (l. ok. 571–610) i `CMHabits` (l. ok. 1224–1252): grupa między „Nawyki i sen” a „Moduły”; wiersz = `Checkbox` (shadcn) z `aria-label` „Odhacz: {nazwa}” + link nazwy do `/nawyki/{id}` + seria z `Flame` (lucide), kolor `#d0682a` przy `streak >= 7`, inaczej `#a1a1aa`; checkbox niezaplanowanego: `disabled`, przerywana ramka. Stan optymistyczny lokalnie, błąd → przywrócenie i `toast.error("Nie udało się zapisać. Spróbuj ponownie.")`. Toast: `„{nazwa}” odhaczone` / `„{nazwa}” odznaczone`, `duration: 6000`, akcja „Cofnij”.
- [ ] **Step 7:** `pnpm -s vitest run src/components/shell` → PASS; e2e: popraw selektory przypiętych w `e2e/*.spec.ts` (grep `Przypięte`), jeśli są.
- [ ] **Step 8: Commit** `feat(powloka): przypięte nawyki z serią i odhaczaniem w pasku`.

### Task 2: Powiadomienia wg CMPanelNotif

**Files:**
- Modify: `src/features/notifications/inbox.tsx`
- Test: `src/features/notifications/inbox.test.tsx`

**Interfaces:** bez zmian (`NotificationBell`, `InboxItem`, akcje z `inbox-actions.ts`).

- [ ] **Step 1: Testy zachowania** (usuń testy wyglądu): `"zakładka Nieprzeczytane pokazuje tylko nieprzeczytane"` (`getByRole("tab", { name: /Nieprzeczytane/ })`, `aria-selected`); `"bez nieprzeczytanych nie ma przycisku Oznacz wszystkie"` (`queryByRole("button", { name: "Oznacz wszystkie" })` null); `"klik we wpis oznacza go jako przeczytany i przechodzi pod url"`; `"pusta lista: Nie masz jeszcze powiadomień"`; `"wszystko przeczytane w zakładce Nieprzeczytane: Wszystko przeczytane"`.
- [ ] **Step 2:** FAIL → **Step 3:** popover 410 px, zakładki `Tabs` (shadcn) z licznikiem znikającym przy 0, kolory ikon: `block` niebieski (`#2643a8` na `#eef2fd`), `renewal`/`renewed` fioletowy (`#5b21b6` na `#f3effe`), `sport` pomarańczowy (`#9a3412` na `#fff1e8`), `habit`/`streak` zielony (`#2f5239` na `#ecf5ee`), `record` żółty (`#3d3206` na `#f6e7a6`); kropka nieprzeczytanych `#d0682a`; grupy „Dziś” / „Wcześniej”; stopka jak w makiecie. Wartości kolorów sprawdź w `CMPanelNotif` i popraw, jeśli makieta mówi inaczej.
- [ ] **Step 4:** PASS → **Step 5: Commit** `feat(powiadomienia): panel wg Rhytm Data Design`.

### Task 3: Pomoc wg CMPanelHelp

**Files:**
- Modify: `src/features/help/help-menu.tsx`, `src/features/help/feedback-dialog.tsx`
- Test: `src/features/help/help-menu.test.tsx`

- [ ] **Step 1: Testy zachowania** (usuń wygląd): `"lista skrótów zawiera D, W, M w kalendarzu"`; `"Pierwsze kroki pokazują N / FIRST_STEP_KEYS.length"` (mianownik z `FIRST_STEP_KEYS`, nie stała 6); `"Co nowego: pierwszy wpis z NOWOSCI, plakietka Nowe znika po otwarciu"`; opinia: `"wysłanie opinii pokazuje Dzięki, dostaliśmy to"` (jeśli już istnieje — zostaw).
- [ ] **Step 2:** FAIL → **Step 3:** wygląd menu i okien wg `CMPanelHelp`; `SKROTY` += `["Widok dnia / tygodnia / miesiąca (Kalendarz)", "D / W / M"]`; mianownik `FIRST_STEP_KEYS.length`; `NOWOSCI` dopisz na górze prawdziwe wpisy z grudnia (z dziennika `docs/superpowers/dziennik/2026-12-*.md`: m.in. 11.12 „Nowy ekran Dziś”, 10.12 „Bez widoku telefonu”, 08.12 powiadomienia); opis okna opinii z „Odpowiadamy z kontakt@rhytm.pl”, jeśli taki adres jest już w aplikacji (grep `kontakt@`) — inaczej bez tego zdania. Ctrl ⇧ K przestaje tu robić `router.push` (przejmuje Task 4).
- [ ] **Step 4:** PASS → **Step 5: Commit** `feat(pomoc): menu i okna wg Rhytm Data Design`.

### Task 4: Szybkie dodawanie nad każdym ekranem

**Files:**
- Create: `src/features/today/quick-add-data.ts` (akcja serwera)
- Create: `src/components/shell/quick-add-host.tsx` (klient, montowany w `app-shell.tsx`)
- Modify: `src/components/shell/app-shell.tsx`, `src/features/today/today-add.tsx`, `src/features/today/today-view.tsx`, `src/features/today/quick-request.ts`, `src/features/today/quick-add-dialog.tsx` (wygląd wg `CMPanelQuick`, toast „Dodano: …”)
- Test: `src/components/shell/quick-add-host.test.tsx`, `src/features/today/quick-add-dialog.test.tsx` (usuń testy wyglądu)

**Interfaces:**
- Produces: `"use server" loadQuickAddData(): Promise<{ ok: true; today: IsoDate; nowMin: number; templates: { id: string; name: string }[]; kinds: ActivityKind[]; sleepLogs: SleepLog[] } | { ok: false; message: string }>` — te same zapytania co odpowiednie pola `loadToday`, tylko one.
- Produces: zdarzenie okna `rhytm:szybko` z `detail: { tekst?: string }` — otwiera okno (Ctrl K „Szybkie dodawanie”, „Szybko dodaj…” na Dziś, „Dodaj blok” w górnym pasku tam, gdzie wołał szybkie dodawanie).
- Produces: `QUICK_ACTIONS` += `"bieg" | "sen"` (pełny formularz z innych ekranów).

- [ ] **Step 1: Testy** w `quick-add-host.test.tsx`: `"Ctrl ⇧ K otwiera okno bez zmiany trasy"` (`router.push` nie wywołany, `loadQuickAddData` wywołane raz); `"zdarzenie rhytm:szybko z tekstem wypełnia pole"`; `"Ctrl ⇧ K na /dzis otwiera jedno okno"` (jeden `dialog`); `"pełny formularz poza Dziś przechodzi pod quickHref(typ)"`; `"błąd ładowania danych: komunikat w oknie, bez zapisu"`.
- [ ] **Step 2:** FAIL → **Step 3:** `QuickAddHost` trzyma stan otwarcia, ładuje dane przy otwarciu, renderuje `QuickAddDialog`; `onFullForm`: na `/dzis` — `router.push(quickHref(...))` (TodayView już obsługuje `?szybko=`), poza Dziś to samo (przejście na Dziś z oknem); `bieg` → `/sport?nowy=bieg`. Usuń z `today-add.tsx`/`today-view.tsx` własne okno szybkiego dodawania (zostaje obsługa `?szybko=` dla pozostałych okien); usuń obsługę Ctrl ⇧ K z `help-menu.tsx` i z ekranu Dziś. Po zapisie `router.refresh()` i toast `Dodano: {opis}`.
- [ ] **Step 4:** PASS; popraw selektory e2e szybkiego dodawania (`e2e/today.spec.ts`, grep `Szybko`).
- [ ] **Step 5: Commit** `feat(powloka): szybkie dodawanie nad każdym ekranem`.

### Task 5: Ctrl K wg CMPanelCmd

**Files:**
- Create: `src/features/search/context-actions.ts`
- Modify: `src/features/search/command-menu.tsx`
- Test: `src/features/search/context-actions.test.ts`, `src/features/search/command-menu.test.tsx` (usuń wygląd)

**Interfaces:**
- Produces: `"use server" loadSearchContext(): Promise<{ ok: true; groups: ContextGroup[] } | { ok: false; message: string }>`, `type ContextGroup = { scope: "cal" | "sport" | "hab" | "mod"; title: "Kalendarz" | "Sport" | "Nawyki" | "Moduły"; items: { title: string; meta: string; href: string }[] }`. Zawartość: dzisiejsze bloki (do 5, meta `dziś HH:MM–HH:MM · kategoria`, href `/kalendarz?dzien=…` jak w `search/actions.ts`), dzisiejsze treningi i szablony siłowni (do 3), aktywne nawyki z serią (do 5, malejąco po serii, meta `{harmonogram} · seria N dni`), moduły: Subskrypcje `N aktywnych · X zł / mies.` (z `summarizeSubscriptions`) + najbliższe odnowienie do 7 dni (`Subskrypcje · kwota · odnowienie jutro/za N dni`), pozostałe strony użytkownika `N pozycji`. Hasła nigdy.
- Consumes: `searchAll(q)` bez zmian.

- [ ] **Step 1: Testy logiki** `context-actions.test.ts` (wzór mocków jak `search/actions.test.ts`): `"bez zalogowania: ok false"`; `"nawyki malejąco po serii, maks. 5"`; `"Subskrypcje: suma miesięczna i najbliższe odnowienie"`; `"hasła nie trafiają do kontekstu"`.
- [ ] **Step 2: Testy zachowania** `command-menu.test.tsx`: `"puste pole: grupy kontekstu i Szybkie akcje"`; `"zakres Nawyki pokazuje tylko nawyki i akcje"`; `"fraza 2+ znaków woła searchAll, akcje filtrowane frazą zostają"`; `"brak wyników: odesłanie do Szybkiego dodawania otwiera okno (rhytm:szybko z frazą)"`; `"błąd kontekstu nie blokuje akcji"`.
- [ ] **Step 3:** FAIL → **Step 4:** zakresy `Wszystko / Kalendarz / Sport / Nawyki / Moduły` z licznikami; „Szybkie akcje” (zawsze, filtrowane frazą): Dodaj blok (`quickHref("blok")`), Zapisz bieg (`/sport?nowy=bieg`), Zapisz trening na siłowni (`quickHref("trening")`), Zapisz sen (`/nawyki?nowy=sen`), Szybkie dodawanie (`rhytm:szybko`), Nowy nawyk, Dodaj moduł (`rhytm:dodaj-modul`) — **bez** wyświetlania skrótów B/R; wyniki `searchAll` mapowane na zakresy (`Moduły` + `Wiersze stron` → „Moduły”, `Nawyki i sen` → „Nawyki”); usuń „Ostatnio” i „Przejdź do”; stopka „hasła nie są przeszukiwane”; wygląd wg `CMPanelCmd` (640 px, `top: 110px`).
- [ ] **Step 5:** PASS; e2e ⌘K (`e2e/*.spec.ts`, grep `Ctrl+K\|Meta+K`) — selektory.
- [ ] **Step 6: Commit** `feat(szukaj): Ctrl K z dzisiejszym kontekstem`.

### Task 6: Komunikaty wg CMFeedback

**Files:**
- Modify: `src/components/ui/sonner.tsx` (wygląd toastów), `src/components/shell/offline-bar.tsx` (wygląd, tekst bez zmian), wspólne kontrolki wskazane w `CMFeedback`, które już istnieją (błąd pola w `FormDialog`/`Field`, spinner w `Button`, `Skeleton`, `ConfirmDialog`, `WordConfirm`) — tylko wygląd
- Modify: toasty błędu zapisu na Dziś i w pasku (Task 1) dostają „Ponów”, gdy akcję da się powtórzyć
- Test: `src/components/shell/offline-bar.test.tsx`, `src/features/today/today-view.test.tsx`

- [ ] **Step 1: Test** `"błąd zapisu statusu bloku: toast z Ponów, Ponów woła akcję drugi raz"` (w `today-view.test.tsx`, akcja `finishBlock` mock: najpierw `{ ok: false }`, potem `{ ok: true }`); offline: zostaje test tekstu (to treść obietnicy, nie wygląd).
- [ ] **Step 2:** FAIL → **Step 3:** wygląd wg `CMFeedback` (toast ciemny 12 px promień, akcja na jasnym tle przycisku; pasek offline wg makiety); „Ponów” w toastach błędu zapisu tam, gdzie wywołanie ma wszystkie argumenty (Dziś: statusy, przeniesienia, przedłużenie; pasek: odhaczenie).
- [ ] **Step 4:** PASS → **Step 5: Commit** `feat(komunikaty): toasty, offline i Ponów wg Rhytm Data Design`.

### Task 7: Błąd 500 i global-error

**Files:**
- Modify: `src/components/errors/server-error.tsx`
- Create: `src/app/global-error.tsx` (własne `<html><body>`, ten sam `ServerError`, bez zależności od layoutu)
- Test: `src/components/errors/server-error.test.tsx` (usuń wygląd)

- [ ] **Step 1: Testy:** `"Odśwież woła retry i zwiększa licznik prób"`; `"druga nieudana próba zwiększa licznik"` (dwa kliknięcia → „próba 2” w tekście licznika); `"Kopiuj kopiuje kod błędu"` (`navigator.clipboard.writeText` z `digest`); `"Zgłoś błąd otwiera okno opinii z kodem"`.
- [ ] **Step 2:** FAIL → **Step 3:** karta „Co teraz” wg `CMServerError` (bez karty „Status usług” i bez stanu „Usługi wróciły”); alert: „To, co zapisałeś przed błędem, jest bezpieczne. Zmiany z tego widoku, których nie zdążyłeś zapisać, mogły przepaść.”; `global-error.tsx` sprawdź w `node_modules/next/dist/docs/` (nazwa propsa ponowienia jak w `src/app/error.tsx`).
- [ ] **Step 4:** PASS → **Step 5: Commit** `feat(bledy): strona 500 wg Rhytm Data Design i global-error`.

### Task 8: Przegląd zgodności z makietami i dokumentacja

**Files:**
- Modify: `docs/superpowers/dziennik/2026-12-11.md` (albo dzisiejszy), `docs/superpowers/stan-projektu.md`, `docs/superpowers/odlozone.md`

- [ ] **Step 1:** Zrzuty makiet: `PW_CHANNEL=chrome pnpm -s mockups:shots CMPanelNotif CMPanelHelp CMPanelQuick CMPanelCmd CMServerError` i porównanie z komponentami (wymiary, odstępy, kolory, czcionki Geist Mono w etykietach) — różnice poprawić w odpowiednich plikach.
- [ ] **Step 2:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` → zielone.
- [ ] **Step 3:** Dziennik (Co zrobione / Decyzje / Otwarte wątki / Błędy), „Do decyzji” z kosztem pomyłki (decyzje Claude ze specu + nowe z wykonania), stan projektu.
- [ ] **Step 4: Commit** `docs: Dziś część B — dziennik, Do decyzji, stan projektu`.
