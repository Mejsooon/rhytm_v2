# Pakiet 7 telefonu: kalendarz

**Cel:** zakładka Kalendarz pokazuje Dzień, 3 dni, Miesiąc i Listę, ma szczegóły wpisów i wyszukiwarkę (plansze „Kalendarz” bez formularza, przeciągania, przytrzymania i pytania o serię, które są w pakiecie 8).

**Spec:** `docs/superpowers/specs/2026-12-24-aplikacja-mobilna-design.md`, pakiet 7. Wygląd: `MCalendar` w artefakcie „Rhytm Mobile Design”.

**Zasady:** te same funkcje co web, bez migracji. Oglądanie i odhaczanie działają bez internetu, reszta wymaga internetu.

## Decyzje

- Jedno wywołanie `calendar({ from, to })` oddaje wszystko z miesiąca i 28 dni przed nim i po nim. Dni, miesiąc, listę i szukanie telefon liczy sam, tymi samymi funkcjami co web, więc odhaczenia bez internetu od razu widać.
- „Dziś” liczy się w strefie z profilu, jak w kalendarzu na webie, a nie w strefie wyjazdu.
- Działania na bloku (odhacz, zakończ, przenieś, zostaw) są wspólne z ekranem Dziś: `use-block-actions.ts`.
- „Dodaj blok”, „Edytuj” i „Usuń” bloku z formularzem dochodzą w pakiecie 8, do tego czasu mówią o tym wprost.

## Zadania

1. **Serwer.** `src/features/phone/calendar.ts` i funkcje `calendar`, `saveCalendarLayers`, `addTask`, `deleteTask`, `loadBlockTaskOptions`, `setBlockTasks`, `undoBlockTasks`, `movePoint`, `setPointCalendar`, `setBookingCalendar`, `restoreSkipped`. Test: `calendar.test.ts`, `functions.test.ts`.
2. **Model w telefonie.** `mobile/src/screens/calendar/model.ts`: dni z wpisami i torami, miesiąc, lista, szukanie. Test: `model.test.ts`.
3. **Widoki.** `index.tsx`, `grid.tsx`, `month.tsx`, `rows.tsx`, `search.tsx`.
4. **Arkusze.** `block-sheet.tsx`, `info-sheet.tsx`, `use-calendar-actions.ts`. Test zachowania: `calendar.test.tsx`.
5. **Zgodność z planszami**, przegląd całej gałęzi, dziennik, pull request.

## Na co uważać

- Szybkie przewijanie miesięcy: spóźniona odpowiedź dla innego miesiąca nie może podmienić widocznego.
- Bez internetu i bez kopii: dzień spoza zapisanego zakresu nie może udawać wolnego.
- Blok przez północ i lot przez północ (dwie części w siatce, jedna na liście).
- Bez zgody na dane o zdrowiu nie ma treningów ani ich przełącznika; pominięte treningi wyjazdu znikają razem z nimi.
- Zegar 12-godzinny i tydzień od niedzieli.
