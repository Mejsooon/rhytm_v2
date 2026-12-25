# Logowanie w telefonie: plan pakietu 3

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** w aplikacji na telefonie można założyć konto e-mailem, zalogować się i zostać zalogowanym, a serwer pilnuje tych samych zasad co w webie.

**Architecture:** Zasady logowania wychodzą z akcji webu do wspólnego pliku `src/features/auth/account.ts`. Korzystają z niego akcje webu i nowe publiczne wejście `POST /api/telefon/konto`, które oddaje sesję w odpowiedzi zamiast w ciasteczkach. Telefon trzyma sesję zaszyfrowaną, a odświeża ją bezpośrednio w Supabase (`@supabase/auth-js`).

**Tech Stack:** Next.js 16, supabase-js, zod 4, Expo SDK 58: `expo-secure-store`, `expo-crypto`, `expo-file-system`, `expo-sharing`, `expo-intent-launcher`, `react-native-webview` (wszystkie działają w Expo Go).

**Spec:** `docs/superpowers/specs/2026-12-24-aplikacja-mobilna-design.md`, część „Logowanie i konto”; makiety: strona `logowanie` w „Rhytm Mobile Design”, plansze 1–14 i 25–28.

Wykonanie: jedna sesja, na końcu jeden przegląd całej gałęzi nastawiony na bezpieczeństwo.

## Global Constraints

- Web bez zmian w zachowaniu: testy `src/features/auth/actions.test.ts` przechodzą bez przeróbek oczekiwań.
- `/api/telefon/konto` działa bez tokenu, nie czyta ani nie zapisuje ciasteczek i sprawdza numer wersji.
- Odpowiedź nie zdradza, czy konto istnieje: rejestracja, nowy kod i reset odpowiadają tak samo i nie szybciej niż po 2 s (`evenAnswer`).
- Każde hasło przy zakładaniu konta przechodzi reguły i kontrolę wycieków na serwerze.
- Hasło i kod nie trafiają do logów ani na dysk telefonu.
- Brak internetu albo awaria nie wylogowuje.
- Bez migracji.

## Poza pakietem

- Google, Apple i linki z e-maili otwierane w aplikacji (plansze 13, 14 i 27): pakiet 30. Przyciski są na ekranie i odsyłają do e-maila, a link resetu otwiera przeglądarkę.
- „Plan Pro trwa dalej” (plansza 28): pakiet z płatnościami, bo dziś nie ma danych o subskrypcji.
- Onboarding: pakiet 11. Do tego czasu ekran „Dokończ start w przeglądarce”.

## Review Focus

1. Strona z Turnstile: token przyjmowany tylko z adresu rhytm, inne adresy się nie otwierają.
2. Odpowiedź w połowie: konto potwierdzone, ale hasło niezapisane. Nie zostaje żadna sesja.
3. Token wygasł w tle albo sesję zakończono na innym urządzeniu: jedno odświeżenie, potem ekran logowania.
4. Start bez internetu z zapisaną sesją: aplikacja się otwiera, nie pokazuje logowania.
5. Piąta zła próba: 5 minut przerwy na telefonie, a zły Turnstile albo limit nie liczą się jako próba.

## Zadania

### Task 1: Wspólne zasady i wejście na serwerze

**Files:** Create `src/features/auth/account.ts`, `src/features/phone/account-functions.ts`, `src/app/api/telefon/konto/route.ts`, `src/lib/auth/attempt-rules.ts` i testy. Modify `src/features/auth/actions.ts`, `src/features/phone/{contract,handle,functions}.ts`, `src/proxy.ts`, `src/lib/user-agent.ts`.

**Produces:** `PHONE_ACCOUNT_PATH`; `PhoneAccountFunctions`: `signIn({ email, password, captcha })`, `signUp({ email, password, terms, captcha })`, `confirmCode({ email, code, password })`, `sendCode({ email, captcha })`, `sendReset({ email, captcha })`. Sukces z sesją: `{ ok: true, accessToken, refreshToken }`, odmowa: `{ ok: false, reason }`. Na liście z tokenem dochodzi `restoreAccount()`, a `accountState` oddaje też `isOnboarded`.

- [ ] Testy: sesja w odpowiedzi, każdy powód odmowy, ta sama odpowiedź dla istniejącego konta, ciasteczka bez znaczenia, zapis listy funkcji.

### Task 2: Turnstile

**Files:** Create `src/app/telefon/sprawdzenie/page.tsx`, `src/features/phone/captcha-page.tsx`, `mobile/src/auth/captcha.tsx` (+ `.web.tsx`). Modify `src/lib/auth/route-guard.ts`.

**Produces:** `useCaptcha(): { ask(): Promise<string | null>; view: ReactNode }`; strona wysyła `{ type: "token", token } | { type: "question" } | { type: "error" }`.

- [ ] Plansza 32: arkusz pokazuje się tylko, gdy Cloudflare o coś pyta.

### Task 3: Sesja w telefonie

**Files:** Create `mobile/src/auth/{storage,session,attempts}.ts` i testy. Modify `mobile/src/api/call.ts`.

**Produces:** `useAccount()`, `openSession(tokens, greeting)`, `run(name, ...args)`, `signOut()`, `refreshAccount()`.

- [ ] Testy z „Review Focus” 3–5.

### Task 4: Ekrany

**Files:** Create `mobile/src/app/konto.tsx`, `mobile/src/screens/account/*`, obrazy w `mobile/assets/account`. Modify `mobile/src/app/_layout.tsx`.

- [ ] Plansze 1–12, 25 i 26 obok zrzutów z aplikacji; plansza 33 „Dokończ start w przeglądarce”.
- [ ] Testy zachowania: kod wysyła się sam po szóstej cyfrze, przyciski czekają na poprawne pola, błąd hasła pokazuje liczbę prób.

### Task 5: Sprawdzenie na prawdziwym Supabase

**Files:** Modify `e2e/phone-api.spec.ts`.

- [ ] Rejestracja, kod z wiadomości, logowanie i strona z Turnstile w CI.
