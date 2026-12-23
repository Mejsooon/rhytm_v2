# Aplikacja desktopowa, pakiet 1: działające okno na Windows

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Pakiet wykonuje jedna sesja, na końcu jeden przegląd całej gałęzi (zasada z `CLAUDE.md`).

**Goal:** instalator Windows, który otwiera produkcyjny rhytm w bezpiecznym oknie.

**Architecture:** osobny projekt `desktop/` z własnym `pnpm-workspace.yaml` i plikiem blokady. Proces główny w TypeScript (ESM, sam `tsc`), decyzje o adresach i uprawnieniach w czystych funkcjach bez Electrona. Bez mostka i preloadu: potrzebują ich dopiero pakiety 3 i 4.

**Tech Stack:** Electron 45.8.2, electron-builder 26.18.1, Playwright (`_electron`), Vitest z głównego projektu.

**Spec:** `docs/superpowers/specs/2026-12-23-aplikacja-desktopowa-design.md`

## Global Constraints

- Adres produkcyjny na stałe: `https://rhytm-v2.vercel.app`. `RHYTM_APP_URL` działa tylko, gdy `!app.isPackaged`.
- Kod po angielsku, teksty dla użytkownika po polsku.
- Okno min. 1024 × 700, systemowy pasek tytułu.
- Vercel i główna instalacja nie pobierają Electrona; `tsconfig.json`, ESLint i Vitest pomijają `desktop/node_modules` i `desktop/dist`.

## Wynik próby Turnstile (23.12)

Produkcyjne `/logowanie` w oknie Electrona 45.8.2: token po 9 s, status „Weryfikacja zakończona”. W zasłoniętym oknie strona się nie dokończyła i skrypt Turnstile się nie wczytał, dopóki próba nie wyłączyła `CalculateNativeWinOcclusion` i `backgroundThrottling`. **Do pakietów 3 i 4:** okno schowane przy zegarze musi mieć `backgroundThrottling: false`, a start w ukryciu trzeba sprawdzić osobno.

## Review Focus

1. Adres podobny do naszego (`https://rhytm-v2.vercel.app.evil.com`, `https://rhytm-v2.vercel.app@evil.com`): nie wchodzi do okna.
2. Start bez internetu, potem powrót sieci: „Spróbuj ponownie” otwiera adres, który się nie wczytał, nie ekran błędu.
3. Przerwane przejście (`ERR_ABORTED`, np. przy pobieraniu pliku): nie pokazuje ekranu „Brak połączenia”.
4. Zamknięcie okna z niezapisanymi zmianami: pytanie, a „Zostań” zostawia okno.
5. Link `javascript:`, `file:` albo własny protokół z treści strony: nic się nie otwiera.

### Task 1: Zasady adresów i uprawnień

**Files:** Create `desktop/src/navigation.ts`, `desktop/src/permissions.ts`, `desktop/src/navigation.test.ts`, `desktop/src/permissions.test.ts`.

**Produces:** `isAppUrl(url: string, appOrigin: string): boolean`; `externalUrl(url: string): string | null` (tylko `https:`, `http:`, `mailto:`); `isSignInUrl(url: string): boolean` (`*.supabase.co/auth/v1/authorize`, zostaje zablokowany do pakietu 2); `mayUse(permission: string, url: string | undefined, media: readonly string[], appOrigin: string): boolean` (`media` tylko z samym `audio`, `clipboard-sanitized-write`).

- [ ] Testy przypadków z Review Focus 1 i 5, kamera, mikrofon z kamerą, obca ramka → odmowa; czerwone, potem kod, zielone.

### Task 2: Okno

**Files:** Create `desktop/src/main.ts`, `desktop/src/config.ts`, `desktop/tsconfig.json`, `desktop/playwright.config.ts`, `desktop/e2e/app.spec.ts`. Modify `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`, `.gitignore`, `scripts/english/glossary.json`.

- [ ] Jedna kopia programu, zapamiętany rozmiar (`windowStatePersistence`), ukryte menu z Ctrl R, zoomem i F11 (bez Ctrl ⇧ R), zasady z Task 1 na nawigacji, przekierowaniach, nowych oknach i uprawnieniach, `will-prevent-unload` z pytaniem „Zostań” / „Wyjdź”.
- [ ] Testy na stronie testowej: strona się otwiera i nie widzi Node; obcy adres trafia do przeglądarki, a okno zostaje; przekierowanie na obcy adres nie wchodzi; `javascript:` nic nie robi; kamera odmówiona; pobranie pliku nie pokazuje ekranu błędu; pytanie przy niezapisanych zmianach.

### Task 3: Ekran „Brak połączenia”

**Files:** Create `desktop/assets/offline.html` (z krojami i krajobrazem), `docs/design/mockups/CMDesktopOffline.dc.html`; Modify `docs/design/mockups/README.md`, `index.html` oraz kanwa.

- [ ] Ekran bez skryptów; przycisk to link na stały adres, który przechwytuje proces główny. Test: serwer wyłączony → ekran; włączony → przycisk otwiera pierwotny adres.
- [ ] Zrzut aplikacji porównany z makietą.

### Task 4: Instalator i CI

**Files:** Create `desktop/electron-builder.yml`, `desktop/build/icon.ico`, `.github/workflows/desktop.yml`.

- [ ] NSIS dla jednego użytkownika, bez podpisu, bezpieczniki ze specu. `pnpm dist` tworzy `Rhytm-Setup-0.1.0.exe`; `electron-fuses read` pokazuje ustawione wartości; spakowany program otwiera produkcyjne logowanie.
- [ ] CI na `windows-latest` tylko przy zmianach w `desktop/`: testy, instalator jako artefakt.

### Task 5: Zamknięcie

- [ ] `pnpm -s test`, `typecheck`, `lint`, przegląd całej gałęzi, dziennik, stan projektu, PR.
