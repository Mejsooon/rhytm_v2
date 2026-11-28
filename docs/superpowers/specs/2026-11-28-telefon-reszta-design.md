# Pakiet Telefon, część 3: powiadomienia, pomoc, indeks Ustawień i uwagi

## Po co
Telefon nie ma wejścia do powiadomień ani do „Pomocy i opinii” (oba tylko w pasku bocznym webu), a indeks Ustawień różni się od makiety. Przy okazji zamykamy odłożone uwagi, na które trafia się w codziennym użyciu.

## Decyzja Mejsona
Z odłożonych uwag wchodzą te odczuwalne; kosmetyka i sprawy techniczne zostają w `odlozone.md`.

## Podejścia
- **A (wybrane): nowe ekrany telefonu na istniejących danych i akcjach webu** (`/api/powiadomienia`, akcje `features/help`). Bez migracji.
- B: pokazać na telefonie dymki z webu: małe, niewygodne i niezgodne z makietami.

## Zakres
**Powiadomienia** (`CMNotifications`, `CMNotificationsEmpty`)
- Dzwonek z kropką w nagłówku Dziś (`CMToday`).
- Pełny ekran: „Wszystkie” / „Nieprzeczytane N”, „Odczytaj”, grupy „Dziś” i „Wcześniej”, koło zębate do ustawień powiadomień, puste stany z tekstami ze skryptu makiety. Stuknięcie otwiera miejsce i oznacza jako przeczytane, jak w webie.

**Pomoc i opinie** (`CMHelp`)
- Ekran z „Centrum pomocy”, „Co nowego” (z plakietką „Nowe”), „Pierwsze kroki n / 6”, formularzem „Napisz do nas” (Pomysł / Błąd / Inne) i stopką z wersją, Regulaminem i Prywatnością. Te same akcje i teksty nowości co w webie; skróty klawiszowe pomijamy.

**Indeks Ustawień** (`CMSettings`)
- Grupy „Konto” i „Moduły”, podpisy z makiety, plakietka stanu push („wł.”), wiersz „Pomoc i opinie”. Bez „Plan i płatności” (pakiet Free/Pro) i bez „połączonych kalendarzy”.

**Odczuwalne uwagi**
- „Nowa strona”: fokus trafia do arkusza.
- „Grupuj według”: liczby mają „po wartości”, grupowanie po ukrytej kolumnie nie udaje „Bez grupowania”, podpowiedź pod listą jak w makiecie.
- „Szybko dodaj”: „Rozpocznij teraz” w stopce, godzina co do minuty.
- „Zaplanuj trening”: „Rozpocznij teraz” zapisuje bieżącą godzinę, nie godzinę z szablonu (także web).
- Planowanie późnym wieczorem nie skraca treningu po cichu: okno pokazuje, że koniec to 23:59.
- „Archiwizuj nawyk”: bez podwójnego zapisu, „Przywróć nawyk” z komunikatem.
- Legenda kalendarza Sportu: inna aktywność o nazwie „Bieg” albo „Siłownia” nie dubluje wpisu.

## Nie robimy
Migracji, planu Free/Pro, połączonych kalendarzy, zasad z `CMFeedback` (toasty, pasek offline, szkielety — osobny przegląd, jak w webie), zmian onboardingu (zrobiony w części C), pozostałych pozycji z `odlozone.md`.

## Ograniczenia
Makiety wygrywają w wyglądzie, czytać też ich skrypty. Próg 800 px, cele dotyku ≥ 44 px, teksty po polsku.

## Decyzje Claude'a (do potwierdzenia)
| Decyzja | Koszt pomyłki |
|---|---|
| Powiadomienia i Pomoc to osobne adresy (`/powiadomienia`, `/ustawienia/pomoc`), działające też „wstecz” | zmiana na arkusze |
| „Centrum pomocy” prowadzi tam, gdzie w webie; gdy web nie ma artykułów, wiersza nie ma | brak wiersza z makiety |
| Plakietka sejfu („Odblokowany”) tylko, gdy stan jest znany po stronie przeglądarki | czasem brak plakietki |

## Co zostaje dla wykonawcy
Podział plików i testy (Vitest, e2e mobilne).
