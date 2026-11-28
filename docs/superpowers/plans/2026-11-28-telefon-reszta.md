# Telefon, część 3 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (albo subagent-driven-development). Kroki mają checkboxy.

**Goal:** Telefon ma powiadomienia, „Pomoc i opinie”, indeks Ustawień z makiety i zamknięte odczuwalne uwagi.

**Architecture:** Dwie nowe trasy w `(app)` na istniejących danych i akcjach; logika dzwonka i menu pomocy wyjęta do hooków wspólnych z webem.

**Tech Stack:** Next.js 16 (cacheComponents), React 19, Tailwind 4, `@/components/controls`, Vitest, Playwright (tylko CI).

**Spec:** `docs/superpowers/specs/2026-11-28-telefon-reszta-design.md`

## Global Constraints
- Makiety `CM*` wygrywają w wyglądzie i zachowaniu; czytaj też ich `<script>`.
- Próg 800 px, cele dotyku ≥ 44 px, teksty i komentarze po polsku, kod płaski.
- Bez migracji; web zmienia się tylko w oknie planowania siłowni (zadanie 4).
- Po zadaniu: `pnpm -s test --testTimeout=30000` (kod wyjścia, nie `grep`), `typecheck`, `lint`, commit z trailerem z `CLAUDE.md`.
- Przed nową trasą przeczytaj w `node_modules/next/dist/docs/` rozdział o stronach z danymi z ciasteczek (`connection` + `Suspense`, jak w `nawyki/archiwum/page.tsx`).

## Review Focus
- Nowe trasy bez sesji przekierowują na logowanie i nie pokazują cudzych danych (zadania 1, 2).
- Błąd `/api/powiadomienia`: komunikat, nie „Nie masz jeszcze powiadomień” (zadanie 1).
- Wysłanie opinii dwa razy szybko: jeden wpis; błąd zostawia tekst w polu (zadanie 2).
- Szerokość ekranu: telefon nie pyta o powiadomienia dwa razy (dzwonek webu i telefonu) (zadanie 1).
- Planowanie o 23:15: widoczny koniec 23:59 i komunikat, zapis zgodny z tym, co widać (zadanie 4).

---

### Task 1: Powiadomienia
**Files:** Modify `features/notifications/inbox.tsx` (+test), `features/today/mobile/m-today.tsx`; Create `features/notifications/mobile/m-inbox.tsx` (+test), `app/(app)/powiadomienia/page.tsx`. Makiety `CMNotifications`, `CMNotificationsEmpty`, `CMToday`.
**Produces:** `useInbox(enabled: boolean)` w `inbox.tsx` zwracający `{ dane, blad, grupy(tylkoNowe), nieprzeczytane, kiedy, oznacz }`; `NotificationBell` i `MInbox` z niego korzystają. Dzwonek telefonu to link do `/powiadomienia` z nazwą „Powiadomienia, N nieprzeczytane”.
- [ ] Testy: „Wszystkie” / „Nieprzeczytane N”; „Odczytaj” woła `markRead` ze wszystkimi nieprzeczytanymi; stuknięcie oznacza i prowadzi do `url`; grupy „Dziś” / „Wcześniej”; „Nie masz jeszcze powiadomień” i „Wszystko przeczytane” z opisami ze skryptu; błąd wczytania; dzwonek na Dziś z kropką tylko przy nieprzeczytanych; testy webu bez zmian asercji.
- [ ] FAIL → implementacja → PASS. Commit `feat(telefon): powiadomienia`.

### Task 2: Pomoc i opinie
**Files:** Create `features/help/mobile/m-help.tsx` (+test), `app/(app)/ustawienia/pomoc/page.tsx`; Modify `help-menu.tsx` (eksport `NOWOSCI`, `KLUCZ_NOWOSCI`), `feedback-dialog.tsx` tylko jeśli teksty pól mają być wspólne (`POLE`). Makieta `CMHelp`.
**Consumes:** `sendFeedback(input)`, `firstStepsCount()`, `setFirstStepsHidden(false)`, `WERSJA`.
- [ ] Testy: wiersze „Co nowego” (plakietka „Nowe” do otwarcia) i „Pierwsze kroki N / 6” (stuknięcie odsłania kartę i prowadzi na `/dzis`); brak „Centrum pomocy”; segment Pomysł / Błąd / Inne zmienia etykietę; „Wyślij” nieaktywne przy pustym polu, podwójne stuknięcie → jedno wysłanie; błąd zostawia treść; sukces z potwierdzeniem; linki Regulamin i Prywatność.
- [ ] FAIL → implementacja → PASS. Commit `feat(telefon): pomoc i opinie`.

### Task 3: Indeks Ustawień
**Files:** Modify `features/settings/mobile/m-settings-index.tsx` (+test), `settings-tabs.tsx` (`phoneHint` z makiety). Makieta `CMSettings`.
- [ ] Testy: nagłówki grup „Konto” i „Moduły”; wiersz „Pomoc i opinie” → `/ustawienia/pomoc`; plakietka „wł.” tylko gdy push włączony; brak „Plan i płatności”.
- [ ] Stan push i sejfu: tylko z istniejących źródeł po stronie klienta (`use-push-device`, stan sejfu), bez nowych zapytań na serwerze; gdy nieznany — bez plakietki.
- [ ] FAIL → implementacja → PASS. Commit `feat(telefon): indeks ustawień`.

### Task 4: Planowanie siłowni
**Files:** Modify `features/sport/gym-plan-dialog.tsx` (+test), `today/mobile/m-quick-add.tsx` (+test).
- [ ] Testy: „Rozpocznij teraz” w oknie planowania woła `onStartNow` z bieżącą godziną (nowy prop `now: string` „HH:MM” od rodzica), nie z godziną szablonu; gdy wybrana długość nie mieści się do 23:59, widać „Koniec przycięty do 23:59.”; w „Szybko dodaj” „Rozpocznij teraz” jest w stopce i bierze godzinę co do minuty.
- [ ] FAIL → implementacja → PASS. Commit `fix(sport): bieżąca godzina i widoczne przycięcie przy planowaniu`.

### Task 5: Drobne odczuwalne
**Files:** `pages/mobile/m-new-page.tsx`, `pages/table/page-table.tsx`, `filter-popover.tsx`, `habits/mobile/m-habit-detail.tsx`, `sport/mobile/m-sport-calendar.tsx` i testy.
- [ ] Testy: po otwarciu „Nowej strony” fokus jest w arkuszu; kolumna liczbowa ma dopisek „po wartości”; grupowanie po ukrytej kolumnie nie zaznacza żadnej pozycji; pod listą „Grupować można po każdej kolumnie oprócz Sekretu. Ocena od najwyższej, data po miesiącach.”; podwójne „Archiwizuj nawyk” → jedno wywołanie; „Przywróć nawyk” pokazuje komunikat; legenda z inną aktywnością „Bieg” ma jeden wpis „Bieg”.
- [ ] FAIL → implementacja → PASS. Commit `fix(telefon): odczuwalne uwagi z przeglądów`.

### Task 6: e2e, przegląd, PR
- [ ] e2e mobilne: dzwonek → powiadomienia (pusty stan); Ustawienia → Pomoc → wysłanie opinii. Sprawdzić stare selektory (`grep -rn "Profil, cele, kosz\|Rozpocznij teraz" e2e src`).
- [ ] Przegląd całej gałęzi świeżym recenzentem; ważne poprawić, drobne do `odlozone.md`; z `odlozone.md` usunąć zamknięte pozycje.
- [ ] Stan i dziennik z „Do decyzji”; push, `gh pr create`; CI zielone. Scalenie po „scal do main”.
