# Kalendarz na gotowych komponentach (web)

Data: 2026-12-09. Gałąź: `feat/kalendarz-shadcn` od `main` (`e69bc80`).

## Cel

Redesign webowego Kalendarza według makiet strony „Kalendarz” na kanwie „Rhytm Design” (CMCalendar, CMCalendarDay, CMCalendarMonth, CMCalendarRenewal, CMBlockDialog, CMCategoryDialog, CMScopeDialog, CMDeleteBlockDialog; kopie w `docs/design/mockups`). Elementy wokół siatki przechodzą na shadcn (zasada z `CLAUDE.md`), siatka zostaje nasza.

## Decyzje Mejsona (9.12)

- **Siatka:** zostaje nasz silnik (`time-grid.tsx`, `month-grid.tsx`, przeciąganie, serie, wyjątki, okno zakresu). Nie instalujemy ReUI Event Calendar (Base UI + dnd-kit, własny model). Wygląd 1:1 z makietą; wszystko wokół na shadcn: Tabs, Switch, Popover, Dialog, ToggleGroup, RadioGroup, Calendar, Textarea, Badge, Sonner.
- **Agenda:** nowy widok „Agenda” w tym pakiecie (lista bloków i odnowień pogrupowana po dniach, ten sam popup bloku).
- **Usuwanie bloku jednorazowego:** od razu, bez okna, toast z „Cofnij”. Blok cykliczny dalej pyta o zakres.
- **Telefon (< 800 px):** bez zmian.
- **Panel boczny dnia (mini kalendarz, „Plan dnia”) i filtry kategorii:** usunięte z webu, jak w makiecie. Zostają przełączniki warstw Treningi / Odnowienia.
- **„Szukaj w kalendarzu”:** otwiera istniejący panel ⌘K od razu z zakresem bloków.

## Elementy (notatki pod makietami)

- Pasek górny: okruszki, „Szukaj w kalendarzu” (Ctrl K), „Nowy blok”.
- Wiersz narzędzi: „Listopad 2026” + plakietka „tydz. 47”, grupa ‹ Dziś ›, chipy warstw „Treningi” / „Odnowienia” z `Switch`, `Tabs` Dzień / Tydzień / Miesiąc / Agenda (linki z `?widok=`).
- Tydzień i dzień: karta z siatką, wiersz „cały dzień” z odnowieniami (fiolet, ikona karty, „Netflix · 43,00 zł”), bloki w kolorze kategorii (trening: przerywana ramka i ikona aktywności, zrobione: ✓), linia „teraz” z godziną i zakreskowana przeszłość, podpowiedź pod siatką. Dzień: jedna szeroka kolumna.
- Miesiąc: 6 × 7, do 3 wpisów w dniu z godziną, reszta „+N więcej” (klik → widok dnia), odnowienia na górze dnia, dzisiejsza data w czarnym kółku, dni spoza miesiąca wyszarzone.
- Popup bloku: shadcn `Popover` obok bloku, lista zadań z `Checkbox`, `Badge` „co tydzień” / „jednorazowy”, Edytuj, czerwone Usuń (ghost).
- Popup odnowienia: `Badge`, kwota, cykl, następne odnowienie, kategoria, „Otwórz w Subskrypcjach”, „Ukryj odnowienia” (wyłącza warstwę + toast z „Cofnij”).
- Okno „Nowy blok”: `Dialog`; Tytuł `Input` z błędem; Kategoria `ToggleGroup` chipów z kropką + „+ Nowa”; Dzień: `Popover` + `Calendar` ze skrótami Dziś / Jutro; Od / Do: nasz `TimePicker` (lista co 15 min) z długością bloku; Powtarzanie `ToggleGroup` + dni tygodnia `ToggleGroup type="multiple"`; Notatka `Textarea`; Przypomnienie `Switch` w wierszu-karcie; zapis + toast z „Cofnij”.
- Okno „Nowa kategoria”: zagnieżdżony `Dialog`, `Input` z błędem duplikatu, kolor jako `RadioGroup` kółek (zajęte wyblakłe), podgląd bloku i chipu; po dodaniu kategoria zaznaczona w oknie bloku + toast.
- Okno „Zmiana bloku cyklicznego”: `Dialog` z `RadioGroup` w kartach (Tylko to wystąpienie / To i następne / Wszystkie wystąpienia), opis zmiany, przy usuwaniu przycisk `destructive`; po zapisie toast z „Cofnij”.

## Zasady

- Zachowanie danych i akcji bez zmian (poza usuwaniem bez okna z cofnięciem). Teksty z makiet kopiowane dokładnie.
- Komponenty bibliotek przez CLI shadcn do `src/components/ui/` (bez nadpisywania istniejących plików); kolory z tokenów.
- Kod płaski, komentarze po polsku; telefon bez zmian (wspólne komponenty kalendarza dzielone przez `max-[799px]:` / osobne gałęzie, jak dziś).
- e2e kalendarza (`calendar.spec.ts`, `visual.spec.ts`, `sport.spec.ts`, `search.spec.ts`) przepisywane razem ze zmianą DOM.

## Poza zakresem

Telefon, integracja z Google, nowe dane w bazie, migracje.
