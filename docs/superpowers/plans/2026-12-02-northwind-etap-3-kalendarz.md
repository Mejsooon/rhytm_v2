# Northwind, etap 3 (Kalendarz) — plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kalendarz (web i telefon) wygląda i działa jak `NWCalendar*`, `NWBlockDialog`, `NWDeleteBlockDialog`, `NWCategoryDialog`, `MNCalendar*`, `MNBlock*`, `MNCategorySheet`, `MNDeleteBlock`, `MNRenewalSheet`; usunięcie bloku można cofnąć przez 5 sekund.

**Architecture:** Kalendarz ma już strukturę z makiet COSS (panel, siatka, miesiąc, dymki, okna, arkusze telefonu), więc etap to przebranie komponentów w klasy Northwind z `docs/design/mockups/coss/northwind*.css` i jedna nowa zasada działania: odroczone usunięcie z „Cofnij”. Dane i migracje bez zmian.

**Tech Stack:** Next.js 16, React 19, Tailwind 4 (tokeny etapu 0), `@/components/controls`, Vitest, Playwright (CI).

**Spec:** `docs/superpowers/specs/2026-11-30-northwind-design.md` (etap 3). Makiety czytać razem ze skryptem (`renderVals`): `NWCalendar.dc.html` jest jedyną makietą webu, `NWCalendarDay/Month/Renewal`, `NWBlockDialog`, `NWDeleteBlockDialog`, `NWCategoryDialog` to jej warianty (`view`, `open`).

## Global Constraints

- Gałąź `feat/northwind-kalendarz` od `main`. Komentarze i teksty UI po polsku; kod płaski. Bez migracji i bez nowych zależności.
- Poza zakresem (decyzje Claude'a, do „Do decyzji”): warstwa **Google** („Google · tylko odczyt”, integracji nie ma, jest w etapie 7 jako krok onboardingu); przycisk **„Zrobione”** w szczegółach bloku (status bloku jest liczony, nie zapisywany); wybór wyprzedzenia przypomnienia (baza ma `remind` jako flagę, makiety web i telefon różnią się: 5 i 10 min).
- Cofanie usunięcia: usunięcie jest odroczone o **5 s** (blok znika od razu, akcja serwera rusza po 5 s lub przy opuszczeniu strony); „Cofnij” w toaście anuluje. Bez zmian w bazie.
- Godziny siatki, godziny aktywne, tydzień od niedzieli i numery tygodni zostają zgodne z ustawieniami kalendarza (`settings.ts`).
- Przed commitem testy dotkniętych plików zielone; na końcu `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint`. Trailer commita z system-reminder (Claude Sonnet 5.5) oraz `Claude-Session`.

## Review Focus

1. Cofnięcie usunięcia: dwa usunięcia pod rząd mają osobne 5 s i osobne „Cofnij”; zamknięcie karty w trakcie odliczania wykonuje usunięcie; błąd serwera po 5 s przywraca blok i pokazuje toast. (Zadanie 1)
2. Blok na granicach siatki (07:00, 23:00), blok krótszy niż 30 min i nakładające się bloki: nic nie wychodzi poza kolumnę i nie zasłania sąsiada. (Zadanie 3)
3. Tydzień od niedzieli: kolumny, numery tygodni w panelu i „tydz. N” w nagłówku zgodne z kalendarzem aplikacji. (Zadania 2, 3)
4. Dzień bez bloków i dzień z wieloma blokami i odnowieniami w miesiącu: „+N więcej”, bez obcięcia odnowień i bez wychodzenia poza komórkę. (Zadanie 5)
5. Usunięcie i zmiana bloku z serii w zakresach „to wystąpienie / to i następne / wszystkie”; cofnięcie usunięcia serii przywraca dokładnie to, co zniknęło. (Zadania 1, 4)

---

### Task 1: Odroczone usunięcie z „Cofnij”

**Files:** Create `src/features/calendar/use-deferred-delete.ts` (+ test); Modify `src/features/calendar/calendar-view.tsx`, `delete-block-dialog.tsx`, `scope-dialog.tsx`, `use-calendar-store.ts` (wejście), `mobile/m-block-detail.tsx`, `mobile/m-calendar-day.tsx` jeśli usuwają bloki; Test: `calendar-view.test.tsx`, `calendar-view-mobile.test.tsx`, `delete-block-dialog.test.tsx`.

**Interfaces — Produces:**
```ts
export function useDeferredDelete(opts: {
  delayMs?: number; // domyślnie 5000
  commit: (job: DeleteJob) => Promise<ActionResult>; // changeOccurrence({ blockId, date, scope, delete: true })
  onRestored?: (job: DeleteJob) => void;
}): {
  pending: DeleteJob[]; // ukryte do odświeżenia danych (klucze wystąpień i, dla serii, zakres)
  schedule: (job: DeleteJob, label: string) => void; // ukrywa, pokazuje toast „Usunięto „X”” z „Cofnij”
  undo: (id: string) => void;
  flush: () => Promise<void>; // wykonuje wszystko od razu (pagehide, odmontowanie)
};
export type DeleteJob = { id: string; blockId: string; date: IsoDate; scope: Scope; keys: string[] };
```

- [ ] **Step 1: Testy** (`use-deferred-delete.test.ts`, zegar sztuczny): „po 5 s wykonuje usunięcie i zdejmuje blok z listy ukrytych”; „Cofnij przed upływem czasu anuluje akcję i przywraca blok”; „dwa zadania mają niezależne odliczanie”; „błąd akcji po 5 s przywraca blok i woła toast błędu”; „flush wykonuje oczekujące od razu, a po flush nic nie odpala drugi raz”; „odmontowanie komponentu flushuje”. W widoku: „usunięcie z dymku ukrywa blok od razu, a changeOccurrence rusza dopiero po 5 s”; „Cofnij w toaście przywraca blok i nie woła akcji”.
- [ ] **Step 2:** testy → FAIL.
- [ ] **Step 3:** Implementacja: toast przez `sonner` (`action: { label: "Cofnij", onClick }`, `duration` = 5 s); `pagehide` i odmontowanie → `flush`. Okno potwierdzenia usunięcia (web: „Usunąć blok?” z opisem „… Przez 5 sekund możesz cofnąć.”, telefon: `MNDeleteBlock`) wywołuje `schedule` zamiast od razu `changeOccurrence`; zakres „to i następne / wszystkie” działa tak samo (ukrywa klucze wystąpień objętych zakresem).
- [ ] **Step 4:** testy → PASS. Commit `feat(northwind): odroczone usunięcie bloku z cofnięciem`.

### Task 2: Nagłówek i panel (web)

**Files:** Modify `calendar-header.tsx`, `calendar-panel.tsx`, `category-filters.tsx` (+ testy tych plików).

- [ ] **Step 1: Testy** (zmiany): nagłówek: tytuł (miesiąc i rok albo „dzień tygodnia, d miesiąca”), drugi wiersz „tydz. N · d–d miesiąca”, `Dzień/Tydzień/Miesiąc` jako `Segment`, strzałki „Poprzedni/Następny tydzień” (nazwa zależy od widoku), „Dziś”, przycisk panelu (`aria-pressed`, „Schowaj/Pokaż panel kalendarza”), „Ustawienia kalendarza” (link), „Dodaj blok” z rozwijanym menu; panel: miniaturka miesiąca z numerami tygodni (przy włączonej opcji) i zaznaczeniem tygodnia/dnia, „Kategorie” z „+”, „Warstwy” (Treningi z Sportu, Odnowienia z Subskrypcji), stopka „Ten tydzień: 42,5 h zaplanowane”.
- [ ] **Step 2:** FAIL → **Step 3:** przebranie w klasy z `NWCalendar` (panel 232 px, wiersze 32 px, kwadraty wyboru w kolorze kategorii, zaznaczony tydzień jako pasek z zaokrągleniem na początku i końcu, dzisiejszy dzień w ciemnym kółku z żółtym numerem `#fde68a`). → **Step 4:** PASS. Commit `feat(northwind): nagłówek i panel kalendarza`.

### Task 3: Siatka dnia i tygodnia (web)

**Files:** Modify `time-grid.tsx`, `day-layout.ts` jeśli trzeba (+ testy), `calendar-view.tsx` (przekazanie).

- [ ] **Step 1: Testy:** nagłówki dni (skrót, numer 32 px, dziś w ciemnym kwadracie, minione dni przygaszone, weekend z tłem `#fafafa`); wiersz „cały dzień” z odnowieniami jako chipy; bloki: tło 7% koloru kategorii, lewy pasek 3 px w kolorze, zaplanowany trening z przerywaną ramką; „teraz” jako czerwona linia z kropką w dzisiejszej kolumnie; minione godziny dzisiaj lekko zaciemnione; **cień nowego wpisu** („+ 10:00–11:00”) pod kursorem w wolnym polu (krok 30 min), klik otwiera menu „Nowy wpis” (Blok, Bieg, Siłownia); blok na 07:00 i 23:00, blok < 30 min, trzy nakładające się bloki.
- [ ] **Step 2:** FAIL → **Step 3:** implementacja wg `renderVals` (pozycjonowanie `pct`, `len`, minimalna wysokość 20 px, kolumny nakładania z `day-layout`). → **Step 4:** PASS. Commit `feat(northwind): siatka kalendarza`.

### Task 4: Dymki i okna (web)

**Files:** Modify `block-popover.tsx`, `new-entry-popover.tsx`, `renewal-popover.tsx`, `block-dialog.tsx`, `scope-dialog.tsx`, `delete-block-dialog.tsx`, `src/features/categories/category-dialog.tsx` (+ testy).

- [ ] **Step 1: Testy:** dymek bloku: kropka i nazwa kategorii, tytuł, „dzień, d miesiąca · od–do”, „Powtarza się …”, pasek postępu zadań, lista zadań z polem dodawania, „Brak zadań w tym bloku.”, „Edytuj”, „Usuń”; dymek odnowienia: nazwa, termin („za 1 dzień”), kwota, kategoria, cykl, następne, „Tylko podgląd. Edytujesz na stronie Subskrypcje.”, „Otwórz w Subskrypcjach”; okno bloku: tytuł (Nowy blok / Edytuj blok), opis, Tytuł, Kategoria z „+ Nowa”, Dzień (DatePicker), Od/Do (komunikat „Podaj godziny jako GG:MM, „Do” później niż „Od”, w zakresie 07:00–23:00.”), Powtarzanie (Nie powtarzaj, Codziennie, Dni robocze, Co tydzień, Własne… z przełącznikami dni pn–nd 36 px), zdanie o powtórzeniu, Notatka, „Przypomnij 5 min wcześniej”; okno zakresu (3 opcje z opisem dat i zdaniem „Zadania z odhaczonych wystąpień nie przepadają.”); okno usunięcia („Usunąć blok?”, opis, „Przez 5 sekund możesz cofnąć.”); okno kategorii (nazwa, błąd „Taka kategoria już jest.”, 8 kolorów z wyblakłymi zajętymi, podgląd bloku „Angielski 18:00–19:00”).
- [ ] **Step 2:** FAIL → **Step 3:** implementacja. → **Step 4:** PASS. Commit `feat(northwind): dymki i okna kalendarza`.

### Task 5: Miesiąc i „Plan dnia” w widoku dnia (web)

**Files:** Modify `month-grid.tsx`, `day-side.tsx` (+ testy).

- [ ] **Step 1: Testy:** miesiąc: nagłówki dni, komórki z numerem (dziś ciemny kwadrat), poza miesiącem przygaszone, weekend z tłem, odnowienia jako chipy (max 4 razem z blokami), chipy bloków z kropką, godziną i nazwą, „+N więcej” prowadzi do dnia, klik w komórkę otwiera dzień; panel boczny dnia „Plan dnia”: liczby Bloki / Godziny / Zadania (`7`, `6,5`, `3/8` albo `—`), lista bloków (kropka, godzina, nazwa, postęp), pusty stan „Brak bloków na ten dzień. Dodaj pierwszy albo kliknij w wolne miejsce siatki.” z „Dodaj blok”.
- [ ] **Step 2:** FAIL → **Step 3:** implementacja. → **Step 4:** PASS. Commit `feat(northwind): miesiąc i plan dnia`.

### Task 6: Telefon

**Files:** Modify `mobile/m-calendar-day.tsx`, `m-calendar-week.tsx`, `m-calendar-month.tsx`, `m-block-detail.tsx`, `m-block-sheet.tsx`, `m-category-sheet.tsx`, `m-renewal-sheet.tsx`, `m-new-entry.tsx` (+ testy), `calendar-header.tsx` (część telefonu).

- [ ] **Step 1: Testy:** dzień: tytuł „Listopad”, „2026 · tydzień 47”, segment Dzień/Tydzień/Miesiąc (linki), pasek dni, podsumowanie „7 bloków · 6 h 45 min zaplanowane”, oś godzin 07:00–23:00, bloki z godzinami i kategorią, „teraz”; tydzień: karty dni z sumą godzin w nagłówku, legenda kategorii, „razem 42 h 45 min”, lista bloków dnia z dopiskiem „zrobione” dla minionych; miesiąc: siatka z kropkami dni, panel wybranego dnia ze statusami („zrobiony”, „w toku”); szczegóły bloku (kategoria, tytuł, termin, powtarzanie, zadania x/y, notatka, przypomnienie, „Zmiany w serii”); arkusz bloku (Data, Godziny, Powtarzaj, Kategoria z „Nowa”, Przypomnienie, Zadania w bloku); arkusz kategorii z podglądem; arkusz usunięcia „Usunąć „X”?” z „Przez 5 sekund możesz cofnąć.”; arkusz odnowienia.
- [ ] **Step 2:** FAIL → **Step 3:** implementacja wg `MNCalendar*` (cele dotykowe ≥ 44 px, baza `mn-*` z `MNToday`). → **Step 4:** PASS. Commit `feat(northwind): kalendarz na telefonie`.

### Task 7: e2e, kontrola wzrokowa, dokumentacja, PR

**Files:** Modify `e2e/calendar.spec.ts` i pozostałe specyfikacje z selektorami kalendarza (`grep -rn "kalendarz" e2e`), `docs/superpowers/dziennik/2026-12-02.md`, `stan-projektu.md`, `odlozone.md`.

- [ ] **Step 1:** e2e dopasowane do nowych nazw (przyciski, dymki), nowy test: usunięcie bloku → „Cofnij” w ciągu 5 s → blok wraca, w bazie jest; drugi: usunięcie bez cofnięcia → po 5 s bloku nie ma w bazie. Nieuruchamiane lokalnie.
- [ ] **Step 2:** `pnpm -s test`, `pnpm -s typecheck`, `pnpm -s lint` → zielone; przegląd całej gałęzi (osobny recenzent).
- [ ] **Step 3:** Dziennik, stan, odłożone; push; `gh pr create`; CI zielone. Scalenie po „scal do main” (bez migracji).
