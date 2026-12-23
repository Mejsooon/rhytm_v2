# Stan projektu rhytm (aktualizuj na koniec każdego etapu)

Ostatnia aktualizacja: 2026-12-23 (aplikacja na Windows, pakiet 5). Skrócony 23.12: pełna historia etapów jest w dziennikach i w gicie (`git show 8658ab86:docs/superpowers/stan-projektu.md`).

## Gdzie jesteśmy

**Web jest zbudowany i na produkcji:** Dziś, Kalendarz, Sport, Nawyki i sen, Pieniądze, Nauka, Projekty, Odżywianie, Podróże, Hasła, Strony, asystent (etapy 1–6), konto, onboarding, Ustawienia i Kosz. Mejson potwierdził 23.12, że funkcje działają, także mapa, zdjęcia i głosówki.

- **Baza:** wszystkie migracje do `20270119100000_health_export` są na produkcji (sprawdzone 23.12). Nie cofać aplikacji do starszych wersji: nie znają nowszych danych.
- **Makiety:** kanwa „Rhytm Web Design”, jej kopia (240 plików) i aplikacja są zgodne. Świadome uproszczenia: `makiety-porownanie-2026-12-23.md`.
- **Bezpieczeństwo:** poprawki po przeglądzie, CSP bez nonce, zgoda na dane o zdrowiu i wiek 16+ są w `main` (PR 193–200).
- **Aplikacja na Windows:** pakiety 1–5 z sześciu są w `main` (PR 206–210): okno, instalator bez podpisu, logowanie Google przez przeglądarkę, ikona przy zegarze, skróty, start z systemem, powiadomienia systemowe, widok 80%, wydania z tagu i aktualizacje w tle. Pakiety 1–4 Mejson sprawdził 23.12. Żadnego wydania jeszcze nie ma, więc prawdziwa aktualizacja jest niesprawdzona. Projekt: `specs/2026-12-23-aplikacja-desktopowa-design.md`.
- **Asystent** działa tylko na kontach z `profiles.assistant_enabled`.

## W toku

- `docs/strona-asystent-plany` (PR 144): dzienniki strony, filmów i rolek z innych rozmów. Nie zamykać ani nie usuwać, bo tych wpisów nie ma w `main`. Scalenie wymaga połączenia dzienników z 19 i 21–23.12.
- `docs/makiety-dzis-2212`: makiety telefonu i ich dziennik, osobna rozmowa.

## Dalej

Kolejność z decyzji Mejsona (`CLAUDE.md`, „Kierunek”):
1. **Aplikacja na Windows i macOS** w Electronie, zbudowana z tego webu. Dalej wydania 0.5.0 i 0.5.1 jako próba aktualizacji, potem pakiet 6: macOS.
2. **Telefon**, osobny projekt wyglądu i wdrożenia.

Nie zaczęte: płatności, dostęp do danych przez MCP i moduł „Filmy i seriale” (makiety na gałęzi `feat/northwind-etap-8-filmy`; rusza tylko na sygnał Mejsona).

## Czeka na Mejsona

- Zgoda na publiczne wydanie aplikacji 0.5.0 (tag `v0.5.0`) i logowanie dwuetapowe na GitHubie przed nim. Potem ręczna instalacja 0.5.0 i próba przejścia na 0.5.1.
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
