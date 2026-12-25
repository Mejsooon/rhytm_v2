# Pakiet 6 telefonu: dodawanie i podsumowanie dnia

**Cel:** z ekranu Dziś można dodać wszystko, co na planszach 10, 16, 24, 26 i 27, i podsumować dzień (plansze 11–14, 29).

**Spec:** `docs/superpowers/specs/2026-12-24-aplikacja-mobilna-design.md`, pakiet 6. Wygląd: `MToday` w artefakcie „Rhytm Mobile Design”.

**Zasady:** te same funkcje co web, bez migracji. Telefon wysyła tylko to, co jest w `PhoneFunctions`. Dodawanie i podsumowanie wymagają internetu, odhaczanie dalej idzie przez kolejkę.

## Decyzje

- Zdanie czyta webowe `parseQuickAdd`. Brak godziny otwiera pełny formularz (plansza), a nie wstawia domyślną jak na webie.
- Trening siłowy z przeszłości nie zapisuje się jako zrobiony: bez serii serwer na to nie pozwala, a serie dochodzą w pakiecie 17. Zapisze się do uzupełnienia, z jasnym opisem pod formularzem.
- Podsumowanie zapisuje całość jednym wywołaniem `saveDaySummary`, a posiłki przez `changeEntries`. „Niezrobione zadania” wymagają nowego opcjonalnego `scope` w pozycji i `moved` w odpowiedzi (id nowych bloków, do cofnięcia).
- Dwa bloki przenoszone w jednym podsumowaniu nie dostają tego samego terminu.
- Klawiatura: `react-native-keyboard-controller` (jest w Expo Go, na Androidzie wymaga nowego APK, tak jak schowek z pakietu 5).

## Zadania

1. **Serwer.** `status-schemas.ts` i `saveDaySummary` (`scope`, `moved`), schematy aktywności do `sport/schemas.ts`, nowe funkcje telefonu: `createHabit`, `discardHabit`, `saveSleepLog`, `deleteSleepLog`, `saveRun`, `planGymSession`, `saveActivity`, `undoSession`, `deleteItems`, `addTripExpense`, `deleteTripExpense`, `saveDaySummary`, `changeEntries`, `undoEntries`. W `today`: opcjonalne `templates`, `kinds`, `mealList`. Testy: `status-actions.test.ts`, `functions.test.ts`, `today.test.ts`.
2. **Dodawanie w telefonie.** `today/draft.ts` (szkic, braki, opisy, wywołania) z testem, `add-sheet.tsx` (szybkie dodawanie i formularz), `components/menu.tsx`, `components/field.tsx`.
3. **Podsumowanie.** `today/summary.ts` (lista, podpowiedzi, terminy bez kolizji, pozycje do zapisu, cofanie) z testem, `summary-sheet.tsx`, `Sheet` z `full`.
4. **Zgodność z planszami**, testy zachowania, przegląd całej gałęzi, dziennik, pull request.

## Na co uważać

- Zgubiona odpowiedź: dodania nie wolno powtórzyć w ciemno; podsumowanie przed ponowieniem liczy listę od nowa.
- Odhaczenia czekające w kolejce muszą dojść przed przeniesieniem zadań.
- Zapisana w telefonie stara kopia dnia nie ma `templates`, `kinds` ani `mealList`.
- Bez zgody na dane o zdrowiu nie ma biegu, treningu, aktywności ani snu.
- Szybkie dodawanie z godziną co do minuty („7:12”), koło godzin ma krok 5 minut.
