# Makiety z 22.12 w aplikacji

Gałąź `feat/makiety-2212`, wychodzi z `docs/makiety-dzis-2212` (PR 187). Źródło: `git diff 8eccd25d..ca553cda -- docs/design/mockups`. Przykładowych danych z makiet nie przenosimy.

## Pakiety

1. **Powiadomienia:** okno na środku z animacją wejścia i wyjścia (prośba Mejsona wygrywa z `CMPanelNotif`), makieta w repo i na kanwie dopasowana.
2. **Pasek i „Zapytaj”:** „nie dziś”, licznik „Nawyki i sen” zgodny z odhaczaniem; głowa ludzika; przełącznik w szczegółach nawyku, archiwum, ćwiczeniu, szablonach, miesiącu i agendzie, z miejscami, które da się wskazać.
3. **Dziś:** „Do tej pory”, „Podsumuj dzień”, blok-nawyk, klik w tekst zadania, Wniosek i znaczek pory, „Wyleciało z głowy”, budżet od 90%, karta asystenta, krajobraz.
4. **Reszta:** wiersz „Moduły”, nazwy bloków w dwóch wierszach, kontrast w Podróżach, skala nagłówków, 1280 px.

## Już zrobione wcześniej w kodzie (bez zmian)

Odhaczanie i „+” w pasku, dzwonek w każdym nagłówku, belka z posiłkami, Bieg i strona 500 bez paska z Dziś, czas nauki z długości lekcji kursu.

## Sprawdzenie

Testy zachowania, `pnpm -s test`, `typecheck`, `lint`, zrzuty 1440 × 900 i 1280 px, jeden przegląd całej gałęzi.
