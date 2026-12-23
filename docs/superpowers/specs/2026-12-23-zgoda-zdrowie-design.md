# Zgoda na dane o zdrowiu i wiek 16+

Decyzje Mejsona z 2026-12-23:

- bez zgody Sport, sen i Odżywianie są zamknięte (krótkie wyjaśnienie i „Włącz”), a waga i wzrost znikają z profilu; reszta działa;
- cofnięcie w Ustawieniach: dane znikają od razu, a kasują się po 30 dniach; do tego czasu włączenie zgody je przywraca;
- osobny ekran po założeniu konta, przed onboardingiem: wiek (wymagany) i zgoda (dobrowolna). Każde konto przechodzi go raz, także konta Google i dotychczasowe.

## Baza

- `profiles`: `age_confirmed_at`, `health_consent` (null = nie zapytano), `health_consent_at`, `health_consent_version`, `health_hold` (odłożona waga i wzrost; nie-null = dane czekają na skasowanie).
- Wyzwalacz przed zapisem: daty nadaje baza, wieku i odpowiedzi nie da się wymazać. Brak zgody czyści wagę i wzrost i odkłada je do `health_hold`; zgoda je przywraca.
- `health_consents`: dziennik zgód (dowód), tylko do odczytu, jest w eksporcie.
- Restrykcyjne RLS na `sleep_logs`, `sport_sessions`, `runs`, `gym_sets`, `activities`, `workout_templates`, `workout_template_items`, `template_skips`, `food_entries`, `food_goals` oraz na powiadomieniach o zdrowiu. Dane znikają więc wszędzie naraz: na Dziś, w kalendarzu, szukaniu, eksporcie i u asystenta.
- Powiadomienia o treningu, posiłku, śnie, rekordzie i tygodniu treningów nie powstają bez zgody.
- `purge_withdrawn_health()` codziennie o 03:41 UTC kasuje dane 30 dni po cofnięciu. Przepisy, produkty, zakupy i katalog ćwiczeń zostają, bo nie mówią o zdrowiu osoby.
- `null` nie blokuje, więc migracja działa ze starym kodem. Kod wymaga nowych kolumn: najpierw migracja, potem scalenie.

## Aplikacja

- `/zanim-zaczniesz` w ramce logowania. Prowadzi tam proxy, wybór strony po logowaniu i powłoka aplikacji. Konto do usunięcia ma pierwszeństwo. Błąd odczytu nikogo nie przekierowuje.
- Moduł Odżywianie zostaje na koncie (limit Free się nie zmienia), ale bez zgody pokazuje kartę z „Włącz”.
- Bez zgody znikają skróty: menu na Dziś, odczyt snu, pierwsze kroki, szybkie dodawanie, nowy wpis w kalendarzu, ⌘K, powiadomienia, cele i sport w Ustawieniach, cele zdrowotne w onboardingu.
- Ustawienia → Konto: karta „Dane o zdrowiu”.
- Asystent bez zgody nie dostaje źródeł sport, sen i odżywianie.
