# Kalendarz wg Rhytm Data Design — projekt (K1 i K2)

Data: 2026-12-11. Dwa PR po kolei (decyzja Mejsona): **K1** `feat/kalendarz-k1` — wygląd i statusy, bez migracji; **K2** `feat/kalendarz-k2` — sekcja „Potwierdzanie bloków” z migracją.

## Po co

Kolejna sekcja pełnego redesignu webu (tylko laptop) według kanwy „Rhytm Data Design”. Makiety wiążą w sprawach wyglądu; czytamy też ich skrypty (zachowania). Wzór stylu: sekcja Dziś (`src/features/today/*`, etykiety `kk` w Geist Mono, karty 12 px, tabele i kontrolki shadcn).

Makiety (`docs/design/mockups/`): `CMCalendar` (tydzień; nakładki `CMCalendarDay` = `view="day"`, `CMCalendarMonth` = `view="month"`, `CMCalendarRenewal` = popover odnowienia, `CMBlockDialog` = okno bloku, `CMCategoryDialog` = nowa kategoria, `CMScopeDialog` = zakres zmiany bloku cyklicznego, `CMDeleteBlockDialog` = stan po usunięciu bloku z toastem), `CMMoveBlock` (okno przeniesienia z Dziś), `CMSettings` sekcja `cal` (`CMSettingsCalendar`). Reguły w bloku CSS „Rhytm Data Design: kalendarz w nowym stylu” wygrywają ze starszymi.

## K1 — cele

1. **Nagłówek i pasek narzędzi**: przycisk „Dodaj blok” (zamiast „Nowy blok”), „Szukaj w kalendarzu” bez `Ctrl K`; tytuł miesiąca, odznaka „tydz. N”, ‹ Dziś ›, warstwy Treningi i Odnowienia (kropka Odnowień szara `#71717a`), przełącznik widoku w stylu ToggleGroup z obrysem; widoki dalej przez `?widok=` w adresie.
2. **Siatka tygodnia i dnia**: wygląd z makiety (etykiety w mono, karta 12 px, bloki 6 px, trening z przerywaną ramką, zrobione/niezrobione przygaszone, trwający z zielonym pierścieniem, linia „teraz” pomarańczowa `#d0682a` z godziną w mono, zakreskowana przeszłość, wejście bloków z animacją). **Zostaje cała doba** z przewinięciem do 07:00 (decyzja Mejsona) — bez ustawienia „Godziny siatki”. **Zostaje dymek „Nowy wpis”** (Blok / Bieg / Siłownia) po kliknięciu pustej komórki (decyzja Mejsona). Przeciągnięcie bloku jednorazowego: toast „… przeniesiony na …” z „Cofnij” (jak w makiecie). Widok dnia według makiety.
3. **Statusy jak w makiecie** (decyzja Mejsona): kalendarz wczytuje `block_statuses` i granicę `profiles.block_status_since` i liczy status wystąpienia tą samą funkcją co Dziś (`occurrenceStatus` w `src/features/today/status-model.ts`). Statusy: Zrobione, Częściowo, Niezrobione, Do potwierdzenia, Trwa, Zaplanowane.
   - siatka i agenda: wygląd bloku wg statusu;
   - miesiąc: znaczniki ✓/× przy wpisach, przy przeszłych dniach podsumowanie „zrobione/wszystkie” (np. „3/4”);
   - popover bloku: odznaka statusu; przy „Do potwierdzenia” przyciski potwierdzenia i „Niezrobione”, które otwiera **to samo okno przeniesienia co Dziś** (`MoveDialog`, akcje `setBlockStatus` / `moveOccurrence` z `src/features/today/status-actions.ts`), z „Cofnij” jak na Dziś;
   - okno bloku: **ostrzeżenie o porze** z prawdziwych danych (`startInsight` z `src/features/today/insight-model.ts`, statusy z 28 dni), z akcją „Ustaw …” na lepszą porę; bez danych (mniej niż próg `startInsight`) ostrzeżenia nie ma.
4. **Miesiąc**: wygląd z makiety, do 3 wpisów (2 przy odnowieniu) i „+N więcej” do widoku dnia; klik w numer dnia → widok dnia.
5. **Agenda**: 7 dni widocznego tygodnia (strzałki przesuwają tydzień), jak w makiecie; pusty stan, gdy cały tydzień pusty (decyzja Claude).
6. **Odnowienia**: chip i popover szare (`#f4f4f5` / `#3f3f46`) zamiast fioletu; zachowanie bez zmian.
7. **Okna**: okno bloku, zakresu, usuwania i nowej kategorii — wygląd z makiet, zachowanie bez zmian (zakres dalej blokuje niedozwolone opcje).
8. **Ustawienia → Kalendarz**: przełącznik „Odnowienia subskrypcji” (to samo ustawienie co warstwa w pasku) i wygląd sekcji wg makiety (bez „Godzin siatki”).

## K2 — cele

Sekcja „:: 03 · Potwierdzanie bloków” w Ustawieniach → Kalendarz, z migracją (`profiles`):
- `confirm_ask boolean not null default true` — „Pytaj »Jak poszło?« po końcu bloku”: wyłączone = na Dziś nie ma trybu „koniec bloku” (panel „Sugestia”); blok i tak czeka w „Do potwierdzenia”.
- `evening_summary boolean not null default true` i `evening_summary_min smallint not null default 1260` (19:00–23:00 co 30 min, check) — „Wieczorne podsumowanie dnia”: tryb wieczorny Dziś zaczyna się o tej godzinie zamiast stałego 21:00; wyłączone = brak trybu wieczornego (podsumowanie dalej dostępne ręcznie).
- `auto_routines boolean not null default true` — „Rutyny oznaczaj automatycznie”: po odhaczeniu ostatniego zadania bloku **cyklicznego** blok dostaje status „zrobione” (z toastem i „Cofnij”); wyłączone = jak dziś, tylko podpowiedź „Zakończyć blok?”.

Opis pod „Pytaj »Jak poszło?«” mówi tylko o ekranie Dziś (makieta wspomina też powiadomienie, którego dziś nie ma — bez obietnic).

Migracja z testem pgTAP; Mejson puszcza ją na produkcję, a kod K2 scalamy dopiero po jego potwierdzeniu (kod czyta nowe kolumny).

## Poza zakresem

- Ustawienie „Godziny siatki” (Mejson: zostaje cała doba).
- Okno bloku od razu po kliknięciu pustej komórki (Mejson: zostaje dymek).
- Integracja z Kalendarzem Google (makieta pokazuje źródło przy jednym bloku).
- Powiadomienie push „Jak poszło?”.
- Telefon.

## Czego unikać

- Zmyślonych liczb (ostrzeżenie o porze tylko z prawdziwych statusów, „3/4” tylko z danych).
- Dwóch różnych logik statusu — kalendarz i Dziś liczą status tą samą funkcją.
- Spowolnienia każdego wejścia do kalendarza ponad potrzebę: statusy czytane dla widocznego zakresu (+28 dni dla ostrzeżenia tylko przy otwarciu okna bloku albo w jednym zapytaniu z zakresem).

## Ograniczenia

- Stos jak w projekcie; kod płaski, polskie teksty, `AS` w SQL.
- Testy wg zasady z 10.12: stare testy wyglądu usuwamy, nowe tylko na zachowania (np. „przeciągnięcie bloku jednorazowego pokazuje Cofnij, które przywraca termin”, „Niezrobione otwiera okno przeniesienia i zapisuje status”, „miesiąc liczy 3/4 z dni przeszłych”, „ostrzeżenie o porze tylko przy danych”). Testy logiki zostają; e2e tylko selektory (m.in. „Dodaj blok” koliduje z przyciskiem zapisu w oknie — selektory zawężyć do nagłówka/okna).

## Podejścia

1. **Dwa PR (wybrane)**: K1 bez migracji scalane od razu, K2 czeka na migrację.
2. Jeden PR — odrzucony: cały redesign czekałby na migrację.

## Decyzje Mejsona (11.12)

Statusy w pełni jak w makiecie; dymek „Nowy wpis” zostaje; cała doba w siatce; sekcja „Potwierdzanie bloków” teraz (K2); dwa PR.

## Decyzje Claude (do „Do decyzji”, z kosztem pomyłki)

- Agenda: 7 dni tygodnia jak w makiecie, z pustym stanem — koszt: przywrócenie zakresu 14 dni.
- „Dodaj blok” bez `Ctrl K` w nagłówku — koszt: jedna zmiana tekstu.
- „Rutyna” = blok cykliczny (makieta nie definiuje) — koszt: zmiana warunku.
- `evening_summary_min` jako minuty od północy (jak reszta czasu w Dziś) — koszt: brak.

## Rozstrzygnięcia po recenzji wykonawcy (Claude)

- **Ostrzeżenie o porze**: dane z osobnej akcji serwera wołanej przy otwarciu okna bloku (28 dni bloków ze statusami → `TodayBlock[]` → `startInsight`). Liczone na żywo przy zmianie godziny w oknie. Dwa warianty jak w makiecie: bursztynowy, gdy `insight.ready`, jest `evening` i start ≥ 18:00 (`startMin >= 1080`, jak w `insight-model`) — z przyciskiem „Ustaw HH:MM–HH:MM” = początek najlepszego okna (`best.from`) i ta sama długość bloku; zielony „Dobra pora…”, gdy start mieści się w najlepszym oknie (`best`). Bez `ready` albo bez `best`/`evening` — nic.
- **Statusy tylko dla bloków**; treningi i odnowienia bez statusu (jak dziś).
- **`MoveDialog` bez zmian w kodzie Dziś**: kalendarz buduje `TodayBlock` z wystąpienia i `busy` z widocznych wystąpień; zapis, „Cofnij” i odświeżenie po stronie kalendarza (`router.refresh` jak w reszcie kalendarza). Jeśli okno okaże się zależne od czegoś tylko z Dziś, wykonawca zgłasza to zamiast przerabiać Dziś.
- **Miesiąc**: statusy i „zrobione/wszystkie” dla całej widocznej siatki (także dni sąsiednich miesięcy), tylko dla dni przeszłych. Przed `block_status_since` status jak w Dziś — pochodny z zadań (`occurrenceStatus`, reguła 4), więc podsumowanie też jest.
- Plan K1 pisze Claude przed wykonaniem.

## Dla wykonawcy

Podział zadań, kolejność, nazwy, które testy wyglądu usunąć — w planach `docs/superpowers/plans/2026-12-11-kalendarz-k1.md` (i później `-k2.md`).
