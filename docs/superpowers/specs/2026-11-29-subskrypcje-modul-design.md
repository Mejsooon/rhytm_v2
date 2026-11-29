# Zmiany: karty statystyk i Subskrypcje jako moduł

Data: 29.11.2026. Źródło: makiety w artefakcie **Rhytm Design**, strony „Web Design” i „Mobile Design”.
Dotyczy wersji na komputer i na telefon (poniżej 800 px). Pracuj na osobnej gałęzi, np. `feat/subskrypcje-modul`.

## Decyzje produktowe (nie zmieniaj ich)

1. **Karty statystyk nad tabelami znikają** ze wszystkich stron: Książki, Projekty, Strony WWW i strony użytkownika.
2. **Jedyny wyjątek to Subskrypcje.** Mają dokładnie 4 stałe karty. Kart nie da się dodać, usunąć, edytować ani przesunąć.
3. **Subskrypcje to wbudowany moduł**, tak jak Hasła. Nie są stroną, nie da się ich usunąć, nie liczą się do limitu stron w planie Free.
4. **Własne strony zostają** bez zmian. Użytkownik nadal tworzy je przez „Nowa strona” (pusta strona albo szablon).

---

## Pakiet 1: usunięcie kart statystyk

**Makiety:** „Książki”, „Projekty”, „Strony WWW”, „Pusta strona (edytor bloków)”, „Menu tabeli”, „Telefon — Edytor strony z „/””.
Plansze „Nowa karta”, „Menu karty” i „Telefon — Nowa karta” zostały usunięte z makiet.

| Plik | Co zmienić |
|---|---|
| `src/features/pages/table/page-table.tsx` | Nie renderuj `PinnedCards` ani `CardDialog` dla stron innych niż Subskrypcje. Usuń pozycję menu tabeli „Dodaj kartę statystyki” (ok. linii 826) |
| `src/features/pages/table/pinned-cards.tsx` | Zostaw tylko widok kart do odczytu, bez menu „⋯”, bez „Dodaj kartę”, bez przesuwania. Albo zastąp go nowym komponentem `SubscriptionCards` (patrz pakiet 2) i usuń ten plik |
| `src/features/pages/table/card-dialog.tsx` (+ test) | Usuń. Okno karty nie jest już nigdzie używane |
| `src/features/pages/templates.ts` | Dla szablonów `books`, `projects`, `websites` ustaw `cards: []`. Z opisów szablonów usuń wzmianki o kartach |
| `src/features/pages/editor/slash-menu.tsx` | Jeśli menu „/” ma blok karty podsumowania, usuń go |
| Telefon: edytor strony (`src/features/pages/editor/mobile/…`) | Usuń przycisk „Dodaj kartę” w nagłówku |
| Okno „Nowa strona” | Podpis „Pola, widoki i karty zmienisz później” → „Pola i widoki zmienisz później” |

**Uwaga, zależność do przeniesienia:** `page-table.tsx` (ok. linii 309) bierze z karty `nearest_date` opcję `done_option_id`, żeby zrobione terminy nie były pilne (np. w Projektach). Przenieś tę informację do konfiguracji szablonu (np. `doneOption` w `templates.ts`) albo do ustawień kolumny daty. Nie może zniknąć razem z kartami.

**Dane:** nie rób migracji kasującej `pinned_cards`. Pole w `settings` zostaje dla zgodności, ale UI go już nie czyta ani nie zapisuje. Walidację w `schemas.ts` zostaw.

---

## Pakiet 2: Subskrypcje — 4 stałe karty

**Makiety:** „Subskrypcje” (web) i „Telefon — Subskrypcje”.

| # | Etykieta | Wartość | Podpis pod wartością |
|---|---|---|---|
| 1 | Miesięcznie łącznie | suma aktywnych w przeliczeniu na miesiąc (roczne / 12) | „12 aktywnych” |
| 2 | Rocznie łącznie | suma aktywnych w przeliczeniu na rok | „roczne liczone jako 1/12 na miesiąc” |
| 3 | Najbliższe odnowienie | nazwa najbliższej aktywnej subskrypcji od dziś | „21.11.2026 · za 4 dni · 43,00 zł” |
| 4 | **Aktywne** (nowa) | liczba wierszy z zaznaczonym „Aktywna” | „z 13 subskrypcji w tabeli” |

- Karty są **zdefiniowane w kodzie** (stała dla modułu), a nie w `settings.pinned_cards`. Użytkownik niczego w nich nie zmienia.
- Liczone ze wszystkich wierszy tabeli. Filtry i wyszukiwanie ich nie zmieniają, a sumy biorą tylko aktywne.
- Web: jeden rząd, 4 równe kolumny. Telefon: siatka 2×2. Tekst w kartach w jednej linii, za długi kończy się wielokropkiem.
- Telefon (`src/features/pages/table/mobile/m-subs.tsx`): 4 karty zastępują obecne 2 karty i pasek „Najbliżej”.
- Do istniejących agregacji (`table-model.ts`) dodaj liczenie aktywnych (np. `count_checked` dla kolumny checkbox „Aktywna”), z testem.

---

## Pakiet 3: Subskrypcje jako wbudowany moduł

**Makiety:** pasek boczny w każdej planszy webu, „Subskrypcje”, „Nowa strona (szablony)”, „Szukaj ⌘K”, „Telefon — Strony”, „Telefon — Szukaj”, „Telefon — Nowa strona”, onboarding (web i telefon).

Wzoruj się na module **Hasła**: strona systemowa użytkownika (`pages.is_system = true`) tworzona przy pierwszym wejściu przez RPC `ensure_passwords_page`.

### Baza (nowa migracja w `supabase/migrations/`)

- Funkcja `ensure_subscriptions_page()` zwraca id strony systemowej Subskrypcji. Kolejność działania:
  1. Jest już strona systemowa z `template_key = 'subscriptions'`: zwróć ją.
  2. Nie ma, ale użytkownik ma zwykłą (nieusuniętą) stronę z `template_key = 'subscriptions'`: oznacz **najstarszą** jako `is_system = true` i zwróć ją. Pozostałe kopie zostają zwykłymi stronami.
  3. Nie ma żadnej: utwórz ją z szablonu `subscriptions`, od razu z `is_system = true`.
- Polityki RLS i blokady usuwania stron systemowych są takie jak dla Haseł. Sprawdź, że nie da się jej usunąć ani przenieść do kosza, także przez API.

### Aplikacja

| Gdzie | Zmiana |
|---|---|
| Trasa | Nowa trasa `src/app/(app)/subskrypcje/page.tsx` na wzór `/hasla` (connection + Suspense, `ensure_subscriptions_page`). Wejście na `/strony/{id}` strony systemowej Subskrypcji przekierowuje na `/subskrypcje` |
| `src/components/shell/nav-items.ts` | Dodaj do `NAV_MODULES` pozycję „Subskrypcje” (ikona wallet). Kolejność: Dziś, Kalendarz, Sport, Nawyki i sen, **Subskrypcje**, Hasła |
| `app-sidebar.tsx` | Strona systemowa Subskrypcji nie pojawia się w sekcji „Strony” ani w „Ulubionych”. Nie ma menu strony (zmiana nazwy, ikona, kosz) |
| Nagłówek strony | Ścieżka „Moduły / Subskrypcje” (jak przy Hasłach). W menu tabeli „⋯” nie ma „Usuń tabelę” |
| `templates.ts` / okno „Nowa strona” (web i telefon) | Szablon `subscriptions` znika z wyboru. Zostają: Pusta strona, Książki, Projekty, Strony WWW. Domyślny szablon na telefonie: Projekty. Klucz `subscriptions` zostaje w `TEMPLATE_KEYS`, bo używa go moduł |
| Limit planu Free (`src/features/plan/load-plan.ts`) | Strony systemowe już są pomijane (`is_system = false`), więc Subskrypcje automatycznie przestają się liczyć. Dodaj test, który to potwierdza |
| Szukaj ⌘K (`src/features/search/actions.ts`, `command-menu`) | Subskrypcje w grupie „Moduły”, nie „Strony”. Wiersze subskrypcji dalej wyszukiwalne (np. „Netflix · Subskrypcje”) |
| Telefon: lista stron (`src/features/pages/mobile/m-pages.tsx`) | Subskrypcje w sekcji „Moduły” razem z Hasłami (nie w Ulubionych ani we „Wszystkich stronach”) |
| Onboarding (`src/features/onboarding/model.ts`) | Wybór „Subskrypcje” trafia na listę modułów, nie stron. Zamiast tworzyć stronę z szablonu, onboarding woła `ensure_subscriptions_page` |
| Teksty | „Wolisz gotowca?” (pusta strona) i karta „Utwórz stronę z szablonu” (Dziś, nowe konto) nie wymieniają Subskrypcji |
| Powiadomienia, eksport, cron odnowień | Działają tak jak dziś. Sprawdź, czy nie filtrują po `is_system = false` w miejscach, gdzie powinny obejmować Subskrypcje (np. `api/cron/powiadomienia`, `api/eksport`) |

### Kolumny Subskrypcji

Kolumny Kwota, Cykl, Odnowienie i Aktywna są potrzebne kartom, kalendarzowi i przypomnieniom. **Nie da się ich usunąć ani zmienić ich typu.** Nazwę zmienić można. Własne dodatkowe kolumny użytkownik nadal dodaje.

---

## Poza zakresem

- Rozbudowa tabel stron (grupowanie, import CSV, filtry): bez nowych funkcji, tylko naprawy błędów.
- Kasowanie starych danych `pinned_cards` z bazy.
- Etap trenera i planowanie: osobny plan.

## Kolejność i PR-y

1. **Pakiet 1** (usunięcie kart) w osobnym PR.
2. **Pakiet 2** (4 karty Subskrypcji), korzysta z czystego stanu po pakiecie 1.
3. **Pakiet 3** (moduł), z migracją. Najpierw migracja i `ensure_subscriptions_page` z testami, potem UI.

## Lista kontrolna (sprawdź przed oddaniem)

- [ ] Książki, Projekty, Strony WWW i nowa pusta strona: nad tabelą brak kart, brak „Dodaj kartę statystyki”, brak bloku karty w „/”.
- [ ] Projekty: zrobione zadania nadal nie są oznaczane jako pilne (po przeniesieniu `done_option_id`).
- [ ] Subskrypcje: 4 karty, w tym „Aktywne”. Brak menu „⋯” na kartach, brak „+”. Wartości zgadzają się z tabelą.
- [ ] Telefon: Subskrypcje mają 4 karty w siatce 2×2, nic się nie zawija.
- [ ] Pasek boczny: Subskrypcje w Modułach między „Nawyki i sen” a „Hasła”. Nie ma ich w Stronach ani w Ulubionych.
- [ ] Nie da się usunąć Subskrypcji: ani z UI, ani przez akcję serwera.
- [ ] Konto, które miało Subskrypcje jako zwykłą stronę, po migracji widzi te same wiersze w module `/subskrypcje`.
- [ ] Nowe konto: wejście na `/subskrypcje` tworzy moduł z szablonu.
- [ ] Licznik stron w planie Free nie liczy Subskrypcji.
- [ ] „Nowa strona” nie ma szablonu Subskrypcje (web i telefon).
- [ ] ⌘K i wyszukiwarka na telefonie: Subskrypcje w grupie „Moduły”.
- [ ] Przypomnienia o odnowieniach i eksport danych działają jak przed zmianą.
- [ ] Testy (`pnpm test`), lint i typy przechodzą. Zaktualizowane testy: `pinned-cards`, `page-table`, `m-subs`, `m-pages`, `app-sidebar`, `command-menu`, `templates`, `onboarding`, `load-plan`.

---

## Uzupełnienia po przeglądzie kodu (Claude, 29.11)

`pages.is_system` dziś znaczy w praktyce „Hasła”. Pakiet 3 musi to rozdzielić po `template_key`:

| Miejsce | Co się stanie bez zmiany |
|---|---|
| indeks `pages_one_system_per_user` | druga strona systemowa w ogóle nie powstanie |
| `ensure_passwords_page`, `adopt_passwords_page` | `/hasla` może zwrócić stronę Subskrypcji |
| `page_fields_guard` | w Subskrypcjach nie da się dodać własnej kolumny |
| `pages_system_guard`, `page_blocks_system_guard`, `page_rows_guard` | komunikaty i reguły Haseł obejmą Subskrypcje |
| `features/calendar/load-calendar.ts` | odnowienia znikną z kalendarza |
| `claim_due_notifications` (SQL) | przypomnienia o odnowieniach przestaną przychodzić |
| `features/search/actions.ts` | wiersze subskrypcji nie będą wyszukiwalne, a strona poprowadzi do `/hasla` |
| `strony/[id]/page.tsx` | wejście na stronę przekieruje do `/hasla` |
| Ustawienia → Sejf (licznik haseł) | policzy subskrypcje jako hasła |
| import CSV (`features/pages/actions.ts`) | zablokuje import do Subskrypcji |

Inne:
- Podpis karty „Rocznie łącznie” różni się: web „roczne liczone jako 1/12 na miesiąc”, telefon „miesięczne × 12”.
  Każda platforma dostaje swój.
- `CMNewPage` nadal wspomina „Karta: liczba przeczytanych w tym roku” przy Książkach — pomijam (decyzja 1).
- `done_option_id` istniejących stron Projektów migracja przepisuje do ustawień kolumny daty.

## Decyzje Mejsona (29.11)
- Moduł przejmuje najstarszą stronę z szablonu tylko, gdy pasuje (jedna tabela z potrzebnymi kolumnami); inaczej zostaje zwykłą stroną i powstaje nowy moduł.
- Moduł ma stałą nazwę „Subskrypcje” i ikonę portfela.
- Claude sam scala 3 PR po zielonym CI (pakiet 3 po migracji Mejsona).
