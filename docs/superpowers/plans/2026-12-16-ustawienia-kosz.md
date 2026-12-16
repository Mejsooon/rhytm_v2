# Plan: Ustawienia i Kosz

Spec: `specs/2026-12-16-ustawienia-kosz-design.md`. Gałąź `feat/ustawienia-data-design`. Każde zadanie kończy się zielonymi testami i commitem.

1. **Migracja** `supabase/migrations/20261230100000_ustawienia_kosz.sql` + `supabase/tests/ustawienia_kosz.test.sql`
   - `notification_settings`: 11 przełączników; rodzaje w `notifications` i `push_log`; `add_module_notifications`; `zdarzenia` w `claim_due_notifications` obejmują nowe rodzaje; `dispatch_notifications` woła nową funkcję.
   - Limity: `check_plan_limit` z nowymi rodzajami, wyzwalacze na książkach, kursach, projektach, przepisach, wyjazdach i `page_rows`.
   - Kosz: `trash_items`, `trash_restores`, `trash_habit`, `trash_block`, `restore_trash_item`; `purge_trash` czyści obie tabele.
   - Długość bloku 45 min, blokada sejfu 30 min, cel nauki do 40 h.
   - Typy w `src/types/database.ts`.
2. **Limity w kodzie:** `plan/limits.ts`, `load-plan.ts`, `limit-dialog.tsx`; akcje i ekrany Nauki, Projektów, Odżywiania, Podróży, Pieniędzy i Haseł oddają `limit`. Testy: `limits`, `load-plan`, akcje.
3. **Wspólne części Ustawień:** `settings/section.tsx` (sekcja, panel, wiersz, stopka), `settings/autosave.tsx` (stan zapisu i kolejka), nagłówek i zakładki. Testy kolejki zapisu.
4. **Ogólne:** profil, cele, sport, wygląd, Kosz. Zapisy częściowe w `settings/actions.ts`.
5. **Konto:** e-mail, hasło, sesje, eksport, usunięcie konta.
6. **Plan:** nowy ekran i okno „Przejdź na Pro”.
7. **Powiadomienia:** rodzaje, akcje, trasa crona, ikony w dzwonku, godziny nawyków, urządzenia.
8. **Kalendarz i Sejf.**
9. **Kosz:** odczyt, model, ekran, usuwanie nawyku i bloku przez nowe funkcje.
10. **Sprawdzenie:** e2e (selektory), zrzuty obok makiet w 1440 i 1920 px z tymczasowego podglądu, przegląd całej gałęzi, dziennik, stan projektu, odłożone, PR.

Testy wyglądu starych kart usuwamy (zasada z 10.12); nowe sprawdzają zachowanie.
