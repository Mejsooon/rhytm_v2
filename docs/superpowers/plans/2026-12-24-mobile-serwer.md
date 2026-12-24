# Wejście dla telefonu na serwerze: plan pakietu 2

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** telefon z tokenem Supabase wywołuje te same funkcje co web, a web działa bez zmian.

**Architecture:** `createClient()` rozpoznaje token, więc istniejące funkcje i trasy działają bez przeróbek. `POST /api/telefon` uruchamia tylko funkcje z jawnej listy i sam sprawdza bramki. Umowa (nazwy, typy, kody) leży w jednym pliku wspólnym dla webu i telefonu.

**Tech Stack:** Next.js 16 (proxy, route handler), supabase-js, zod 4, Expo.

**Spec:** `docs/superpowers/specs/2026-12-24-aplikacja-mobilna-design.md`, część „Serwer”.

Wykonanie: jedna sesja, na końcu jeden przegląd całej gałęzi nastawiony na bezpieczeństwo.

## Global Constraints

- Web bez zmian: żądania bez `Authorization: Bearer` idą dokładnie tą samą drogą.
- `/api/telefon` bez tokenu zawsze 401, także z ważnym ciasteczkiem. Przy tokenie ciasteczka są ignorowane.
- Token działa tylko na `/api/*`, nie na stronach (tam są też Server Actions).
- Funkcja bez schematu argumentów nie trafia na listę.
- Odpowiedzi: `{ result }` albo `{ redirect }`; odmowy `{ code }`: 401 `session`, 403 `start` | `onboarding` | `deleting`, 404 `missing`, 400 `arguments`, 426 `version`, 503 `unavailable`, 500 `server`.
- Awaria Supabase to 503, nie 401: telefon nie może przez nią wylogować.
- Bez migracji.

## Review Focus

1. Token i ciasteczko różnych osób w jednym żądaniu: liczy się tylko token.
2. Wygasły token: 401. Awaria Supabase: 503.
3. Konto do usunięcia albo bez potwierdzonego wieku: funkcja spoza etapu 403, właściwa przechodzi.
4. Nazwa `constructor` albo `__proto__`: 404.
5. Brak albo zły numer wersji: 426.

## Zadania

### Task 1: Serwer

**Files:** Create `src/features/phone/{contract,functions,handle,check-phone,version}.ts`, `src/lib/auth/{bearer,account-state}.ts`, `src/app/api/telefon/route.ts` i testy. Modify `src/lib/supabase/server.ts`, `src/proxy.ts`.

**Produces:** `PhoneFunctions`, `PHONE_PATH`, `VERSION_HEADER`, `RefusalCode`; na liście `accountState()` i `confirmStart({ isOldEnough, healthConsent })`.

- [ ] Testy z „Review Focus”, przekierowanie `/logowanie` → 401, inne → `{ redirect }`.
- [ ] Zapis listy funkcji, etapów i kształtu argumentów w teście (`z.toJSONSchema`).

### Task 2: Telefon

**Files:** Create `mobile/src/api/call.ts` z testem, `mobile/src/screens/update.tsx`. Modify `mobile/src/app/_layout.tsx`.

**Produces:** `call(token, name, ...args)`; po 426 cała aplikacja pokazuje „Zaktualizuj aplikację”.

- [ ] Plansza `MUpdate` w „Rhytm Mobile Design” i ekran taki sam.

### Task 3: Sprawdzenie na prawdziwym Supabase

**Files:** Create `e2e/phone-api.spec.ts`.

- [ ] Token z prawdziwego logowania: `accountState`, `confirmStart`, `/api/powiadomienia`; samo ciasteczko 401; strona z tokenem 404.
