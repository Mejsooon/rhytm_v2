# Telefon, pakiet 5: ekran „Dziś” i arkusze bloku

**Cel:** „Dziś” w telefonie pokazuje prawdziwy dzień i pozwala go prowadzić, także bez internetu w zakresie odhaczania.

**Projekt:** `docs/superpowers/specs/2026-12-24-aplikacja-mobilna-design.md`. Makiety: strona „Dziś” w „Rhytm Mobile Design”, źródło `MToday.dc.html`.

## Zakres

| Plansze | Gdzie |
|---|---|
| 1–9, 15, 17–23, 25, 28 | ten pakiet |
| 10–14, 16, 24, 26, 27, 29 (dodawanie, formularze, podsumowanie) | pakiet 6 |
| karta „Asystent wraca do rozmowy” | pakiet 29 |

Miejsca, których jeszcze nie ma (Kalendarz, szczegóły wyjazdu, asystent o bloku), otwierają istniejącą zakładkę albo mówią, że to jeszcze nie działa.

## Decyzje

1. **Telefon liczy dzień sam.** Funkcja `today` oddaje dane z `loadToday`, a wiersze, liczby, propozycje i wniosek liczą te same pliki co w webie. Inaczej odhaczenie bez internetu nie zmieniłoby liczb, a upływ czasu wymagałby kolejnych zapytań.
2. **Kolejka nakłada się na dane przed obliczeniami.** Jedna funkcja wstawia odhaczenia z `changes.ts` do zadań, nawyków i statusów, więc cały ekran widzi ten sam stan.
3. **Odhaczenia idą przez `saveChange`, reszta wprost.** Zakończenie z przeniesieniem zadań, przedłużenie, zmiana terminu i szablon wymagają internetu. Nieudany zapis pokazuje „Ponów”.
4. **Typy w CI sprawdzamy z pakietami webu.** Wspólne pliki mają typy z kodu serwera. Testy i pakowanie idą najpierw bez pakietów webu, więc dalej pilnują, że telefon nie uruchamia kodu serwera.

## Kroki

- [ ] Serwer: `today` i funkcje bloku na liście telefonu, z testami kształtu.
- [ ] Wspólny kod: `flow-model.ts` bez ikon webu, CI telefonu.
- [ ] Telefon: dane dnia z kolejką (`screens/today/day.ts`) z testami.
- [ ] Ekran: Teraz, pytanie po bloku, liczby, do potwierdzenia, przebieg, nawyki, tydzień, warto wiedzieć; wolny dzień, nowe konto, wczytywanie.
- [ ] Arkusze: szczegóły, zakończenie, przeniesienie, wniosek, szablon.
- [ ] Wyjazd: trzy stany karty.
- [ ] „Cofnij” i „Ponów” w pasku, także przy otwartym arkuszu.
- [ ] Porównanie z planszami, przegląd całej gałęzi, e2e.
