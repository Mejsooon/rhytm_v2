# Dziś według „Rhytm Data Design”, część A (ekran Dziś)

Data: 2026-12-11. Gałąź: `feat/dzis-data-design` od `main` (`7821d41`).

## Cel

Przebudowa ekranu Dziś według makiet sekcji „Dziś” z kanwy „Rhytm Data Design”: CMTodayFlow (tryby `day`, `ended`, `evening`, `free`, `pole`, okna `summary` i `move`) i CMEmptyToday. Zachowania, teksty i dane przykładowe: `specs/2026-12-11-dzis-makieta-zachowania.md` (sekcje 0–6 i 10). Bloki z notatek pod makietami: Table, Checkbox, Progress, Button, Dialog, ToggleGroup, RadioGroup, Popover, DropdownMenu, Tooltip, Empty, Sonner z `src/components/ui`.

Część B (osobny PR, później): pasek boczny (przypięte nawyki z serią), panele powłoki (powiadomienia, pomoc, szybkie dodawanie, Ctrl K), wzorce komunikatów (CMFeedback) i błąd 500.

## Decyzje Mejsona (11.12)

- Dwie części; ta to A.
- Z Dziś znikają: roczna siatka nawyków, pierścień statusów tygodnia, przełącznik „Ten tydzień / Poprzedni”, karta „Teraz” (zastępuje ją podświetlony wiersz w „Przebiegu dnia”) i słupki tygodnia w hero. Dane i akcje zostają; roczna siatka zostaje w module Nawyki.
- „Przebieg dnia”: nawyki tylko te z godziną (`habits.remind_at`); bez godziny są tylko w „04 · Nawyki”.
- „Wniosek” jak w makiecie: najlepsze okno startu kontra bloki po 18:00, pokazuje się po 20 zrobionych blokach, wcześniej pasek „zbieramy dane 0/20”.
- „Zakończ” z oknem „Co z resztą?” i „Zapisz blok jako: Częściowo / Zrobiony / Niezrobiony” — pełne, z migracją statusu `partial`.
- Menu „⋯” trwającego bloku: „Przedłuż o 15 min”, „Zakończ teraz…”, „Pomiń blok”; szybkie „Przenieś” z 3 propozycjami przy blokach w planie i niezrobionych. Wszystko z „Cofnij”.
- Dzień wolny: „Podpowiedzi na dziś” i „Z szablonu dnia”.

## Decyzje Claude (z kosztem pomyłki, do „Do decyzji”)

1. **Status `partial`:** migracja `20261217100000_status_czesciowo.sql` rozszerza check `block_statuses.status` o `'partial'` + pgTAP. Kod działa na starej bazie: zapis `partial` przy błędzie check (`23514`) zapisuje `done` i pokazuje toast „Zapisano jako zrobiony (częściowo będzie dostępne po aktualizacji)”. Koszt: mały.
2. **Niezrobione zadania przy „Zakończ”** (zadania są przypięte do wystąpienia bloku):
   - „Przenieś na jutro” → do jutrzejszego wystąpienia tego samego bloku, a gdy go nie ma — do pierwszego jutrzejszego bloku tej samej kategorii; gdy żadnego — opcja wyłączona z podpisem „Jutro nie ma bloku tej kategorii”.
   - „Dołącz do następnego {bloku}” → najbliższe przyszłe wystąpienie bloku tej samej kategorii (podpis z jego datą i nazwą); brak → opcja wyłączona.
   - „Usuń z planu” → usunięcie niezrobionych zadań (z „Cofnij” przez odroczone usuwanie).
   Koszt: mały.
3. **„Przedłuż o 15 min”** zmienia koniec tego wystąpienia (wyjątek bloku jak przy przeciąganiu w Kalendarzu); blok cykliczny nie zmienia serii. Koszt: brak.
4. **„Pomiń blok”** = status `missed` bez powodu. Koszt: brak.
5. **„Podpowiedzi na dziś”** (do 3): najbliższy zaplanowany blok z kolejnych 7 dni, który mieści się dziś w wolnym czasie (meta „z planu na {dzień}”); blok z wczoraj ze statusem `missed` albo niepotwierdzony („zaległe z wczoraj”); nawyk z godziną, nieodhaczony dziś („nawyk na dziś”). „Na dziś” przenosi wystąpienie na dziś (istniejące `moveOccurrence`) albo dla nawyku tworzy blok jednorazowy w jego godzinie; „Dodane” cofa. Koszt: mały (dobór reguł).
6. **„Z szablonu dnia”:** okno z blokami z tego samego dnia tygodnia sprzed 7 dni (checkboxy, domyślnie wszystkie), „Wstaw (N)” tworzy bloki jednorazowe dziś w tych godzinach z tymi kategoriami (bez zadań); toast z „Cofnij”. Koszt: mały.
7. **Sen w „Przebiegu dnia”:** ostatnia noc (`sleepLogs`) jako pierwszy wiersz i planowany sen jako ostatni (godzina z `profile.sleep_bedtime`, długość z celu). Koszt: brak.
8. **Wiersz „wczoraj”:** niepotwierdzone bloki z wczoraj (pierwsze wiersze), znikają po decyzji. Koszt: brak.
9. **Karta „Plan tygodnia %”:** % zrobionych bloków spośród tych, których termin minął w tym tygodniu, + różnica do średniej z 4 tygodni (zmiana w modelu `today-stats`). Koszt: kosmetyka.
10. **Tryby ekranu** wynikają z danych i zegara, nie z przełącznika: `ended` gdy blok skończył się < 2 h temu i czeka na decyzję; `evening` po 21:00, gdy są bloki do decyzji albo gdy dzień jest podsumowany; `free` gdy dziś nie ma bloków; nowe konto gdy brak bloków, nawyków i snu w ogóle (jak dziś „Pierwsze kroki”). Koszt: mały.
11. **„Twój sport” (pole):** karta „Bieg · tydz.” bierze sport z Ustawień → Twój sport, jak obecna karta KPI. Koszt: brak.

## Zasady

- Teksty z makiet kopiowane dokładnie; liczby z danych.
- Komponenty z `src/components/ui/`; brakujące (`dropdown-menu`, `alert`) przez CLI shadcn bez nadpisywania istniejących plików (CLI 4.24.1 dopisuje fałszywą paczkę `cn` — cofać).
- System wizualny z makiety: etykiety sekcji `:: 0N · NAZWA · meta` (Geist Mono, wielkie litery), liczby i godziny mono, tytuł z szarym „/ godzina”. Geist Mono przez `next/font` (jest już Inter).
- Testy wg zasady z `CLAUDE.md`: stare testy ekranu Dziś usuwamy; nowe tylko na zachowanie (np. „Zakończ” z niezrobionymi zadaniami przenosi je, „Cofnij” przywraca status, „Na dziś” wstawia blok); modele i akcje z testami logiki.
- e2e `today.spec.ts` przepisane na nowy DOM (te same ścieżki: potwierdzenie, niezrobione z powodem, przeniesienie, podsumowanie, odhaczenie zadania i nawyku, dodanie bloku, pierwsze kroki, szybkie dodawanie).
- Wygląd: tymczasowa strona `src/app/dev/dzis/` z danymi przykładowymi i zrzut 1440 px porównany z makietą dla każdego trybu; strona usuwana przed commitem.

## Poza zakresem

Część B (powłoka, panele, komunikaty, 500), Electron, telefon.
