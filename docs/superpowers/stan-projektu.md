# Stan projektu rhytm (aktualizuj na koniec każdego etapu)

Ostatnia aktualizacja: 2026-12-26 (nowa marka w webie). Skrócony 23.12: pełna historia etapów jest w dziennikach i w gicie (`git show 8658ab86:docs/superpowers/stan-projektu.md`).

## Gdzie jesteśmy

**Web jest zbudowany i na produkcji:** Dziś, Kalendarz, Sport, Nawyki i sen, Pieniądze, Nauka, Projekty, Odżywianie, Podróże, Hasła, Strony, asystent (etapy 1–6), konto, onboarding, Ustawienia i Kosz. Mejson potwierdził 23.12, że funkcje działają, także mapa, zdjęcia i głosówki.

- **Baza:** wszystkie migracje do `20270119100000_health_export` są na produkcji (sprawdzone 23.12). Nie cofać aplikacji do starszych wersji: nie znają nowszych danych.
- **Makiety:** kanwa „Humaday Web Design”, jej kopia i aplikacja są zgodne. Świadome uproszczenia: `makiety-porownanie-2026-12-23.md`.
- **Bezpieczeństwo:** poprawki po przeglądzie, CSP bez nonce, zgoda na dane o zdrowiu i wiek 16+ są w `main` (PR 193–200).
- **Aplikacja na Windows:** pakiety 1–5 z sześciu są w `main` (PR 206–211): okno, instalator bez podpisu, logowanie Google przez przeglądarkę, ikona przy zegarze, skróty, start z systemem, powiadomienia systemowe, widok 80%, wydania z tagu i aktualizacje w tle. Wszystkie pięć Mejson sprawdził (23–24.12), także aktualizację z 0.5.0 na 0.5.1. Wydania: GitHub Releases. Projekt: `specs/2026-12-23-aplikacja-desktopowa-design.md`.
- **Asystent** działa tylko na kontach z `profiles.assistant_enabled`.

## W toku

- `feat/web-brand`: nowa marka w webie (nazwa „Humaday”, okrągłe logo, rysunki z linii). Nazwa jest w `src/lib/brand.ts`, logo w `src/components/brand/logo-paths.ts`, ikony robi `node scripts/brand/render.mjs`. Po scaleniu Mejson wkleja szablony maili (`docs/setup.md`, krok 2.7). Osobne etapy: telefon, program na komputer, adresy i domeny, baza.
- `docs/strona-asystent-plany` (PR 144): dzienniki strony, filmów i rolek z innych rozmów. Nie zamykać ani nie usuwać, bo tych wpisów nie ma w `main`. Scalenie wymaga połączenia dzienników z 19 i 21–23.12.
- `docs/makiety-dzis-2212`: makiety telefonu i ich dziennik, osobna rozmowa.

## Dalej

Kolejność z decyzji Mejsona (`CLAUDE.md`, „Kierunek”):
1. **Aplikacja na Windows i macOS** w Electronie, zbudowana z tego webu. Wersja na macOS jest na `main`, budowana i testowana w CI, bez publicznego wydania i bez próby na prawdziwym Macu. Dalej druga część pakietu 6: podpis, notaryzacja i aktualizacje na macOS, gdy będzie konto Apple.
2. **Telefon** (iOS i Android, Expo): projekt w `specs/2026-12-24-aplikacja-mobilna-design.md`, zatwierdzony 24.12 razem z makietami. Pakiet 1 z 33 (szkielet) jest w `main` (PR 213 i 215), działa na iPhonie w Expo Go i na Androidzie z pliku APK. Pakiet 2 (połączenie z serwerem) jest w `main` (PR 216). Pakiet 3 (logowanie, rejestracja, wiek i zgoda, konto do usunięcia) jest w `main` (PR 218). Pakiety 4 (dane bez internetu), 5 (ekran „Dziś”) i 6 (dodawanie i podsumowanie dnia) są w `main` (PR 219–221). Pakiet 7 (kalendarz) jest w `main` (PR 222). Pakiet 8 (formularz, powtarzanie i przeciąganie bloków) jest w `main` (PR 223). Pakiet 9 (nawyki) jest w `main` (PR 224). Pakiet 10 (sen) jest w `main` (PR 225). Pakiet 11 (start: cele, oś dnia, nawyk) jest w `main` (PR 226). Pakiety 12 (powiadomienia), 13 (moduły i szukanie) i 14 (ustawienia i konto) są w `main` (PR 227–230), migracje przeszły 24.12. Powiadomienia na Androidzie czekają na Firebase, a na iPhonie na płatne konto Apple. Mejson potwierdził 24.12, że aplikacja działa na iPhonie. Pakiet 15 (kosz i pomoc) jest w `main` (PR 231). Pakiet 16 (Sport: tydzień, historia, plan, bieg i inne sporty) jest w `main` (PR 232). Pakiet 17 (trening na siłowni) jest w `main` (PR 233). Pakiet 18 (szablony, ćwiczenia, statystyki biegu) jest w `main` (PR 234). Pakiet 19 (pieniądze: miesiąc i transakcje) jest w `main` (PR 235). Pakiet 20 (subskrypcje, konta, kategorie) jest w `main` (PR 236). Pakiet 20b (import z CSV) jest w `main` (PR 237). Pakiet 21 (nauka) jest w `main` (PR 238). Pakiet 22 (projekty) jest w `main` (PR 239). Pakiet 23 (odżywianie: dzień, plan, zakupy) jest w `main` (PR 240). Pakiet 24 (przepisy i produkty) jest w `main` (PR 241). Pakiet 25 (podróże bez map) jest w `main` (PR 242). Pakiet 25b (mapy) jest w `main` (PR 243). Pakiet 26a (strony: lista, strona, bazy danych, wiersze) jest w `main` (PR 244). Pakiet 26b (kolumny, CSV, nowe bazy, ikony) jest w `main` (PR 245). Pakiet 27 (edytor stron) jest w `main` (PR 246). Pakiet 28 (asystent i jego ustawienia) jest w `main` (PR 247). Pakiet 29 (głosówki, ułożone plany, powroty) jest w `main` (PR 248). Pakiet 30 (logowanie Google i Apple) jest w `main` (PR 249); Apple czeka na konto Apple Developer. Pakiet 31 (hasła): próba szyfrowania jest w `main` (PR 250) i przeszła na wirtualnym iPhonie; Android niesprawdzony. Ekrany Haseł i ustawienia sejfu są w `main` (PR 256); w Expo Go sejf się nie otwiera, potrzebna pełna wersja aplikacji. Zostają pakiety 32 (plan i płatności, najpierw projekt) i 33 (sklepy).

Nie zaczęte: płatności, dostęp do danych przez MCP i moduł „Filmy i seriale” (makiety na gałęzi `feat/northwind-etap-8-filmy`; rusza tylko na sygnał Mejsona).

## Czeka na Mejsona

- Skrzynka `kontakt@humaday.com`: dopóki nie działa, aplikacja i maile mają `kontakt@rhytm.pl`, a makiety już nowy adres.
- Konto Apple Developer (99 USD rocznie) przed betą i ktoś z Makiem na godzinny test.
- Logowanie dwuetapowe na GitHubie: niepotwierdzone, czy włączone.
- „Do decyzji” z nowych układów w dziennikach 21 i 22.12. Koszt pomyłki jest prawie wszędzie mały. Dwa punkty wymagają wyboru: wybór istniejącego bloku w oknie zadania (Projekty) i liczba pytań w opisie planu Ultra.
- „Require current password when updating” w Supabase (`docs/setup.md`, krok 2.6): niepotwierdzone, czy włączone.
- Polityka prywatności i regulamin w aplikacji to zaślepki. Ich treść i treść zgody na dane o zdrowiu sprawdza prawnik.
- Zgoda na usunięcie nieużywanych kolumn (`odlozone.md`, „Osobne decyzje”).
- Import wyciągu z prawdziwego pliku z banku: niepotwierdzony.

## Wskazówki do pracy

- **Kopie robocze:** pracować w `git worktree` od `origin/main`. Główny folder stoi na `main` i aktualizuje się tylko na prośbę Mejsona. Gdy `git worktree remove` pada na „Filename too long”, kopię usuwa PowerShell `Remove-Item -LiteralPath "\\?\C:\…" -Recurse -Force`, potem `git worktree prune`.
- **Ekrany** są na całą szerokość okna, nawet gdy makieta ma `max-width` (Mejson, 12.12). Sprawdzać 1440 i 1920 px.
- **Makiety:** czytać też skrypt i style animacji, nie tylko zrzut. Test wczytania musi czytać konsolę, bo błąd składni w skrypcie makiety nie zatrzymuje strony.
- **Wygląd bez logowania:** tymczasowa strona `src/app/dev/…` z danymi przykładowymi, usuwana przed commitem. `pnpm dev` potrafi serwować stary HTML; pomaga restart.
- **shadcn:** CLI 4.24.1 dopisuje fałszywą paczkę `cn` i potrafi nadpisać `globals.css` oraz pliki `ui/*`; takie zmiany cofać. Własne zmiany w kodzie dostawcy mają znacznik `// rhytm:`.
- **`cacheComponents`** trzyma opuszczony ekran w `<Activity>`, więc stan zostaje po wyjściu. To, co ma zniknąć, czyścić w sprzątaniu `useLayoutEffect`.
- **Części wspólne ekranów:** `dziennik/2026-12-21.md`, wpis „Aplikacja: nowy układ Dziś i części wspólne”.
- **Testy ekranów** puszczać jako jeden przebieg; dwie części naraz przekraczają limity czasu.

## Ważne miejsca w kodzie

- **Moduły:** `src/features/<moduł>/`, z akcjami serwera w `actions.ts`.
- **Strony:** `src/features/pages/`, tabela w `table/`, edytor bloków w `editor/`.
- **Asystent:** `src/features/assistant/`, zmiany z „Cofnij” w `changes/`.
- **Aplikacja na komputer:** `desktop/`, z własną instalacją (`pnpm install` w tym folderze). `pnpm start` otwiera okno, `pnpm test` testuje, `pnpm dist` robi instalator w `desktop/release/`.
- **Powłoka:** `src/components/shell/`. **Kontrolki:** `src/components/ui/`, starsze w `src/components/controls/`.
- **Testy:** e2e w `e2e/`, pgTAP w `supabase/tests/`, zrzuty w `e2e/visual.spec.ts`.
