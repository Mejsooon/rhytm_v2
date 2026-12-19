# Plan: asystent, etap 1 (Rozmowy, tylko czytanie)

Spec: `specs/2026-12-19-asystent-wdrozenie-design.md`, zachowania: `specs/2026-12-18-asystent-design.md`. Wykonanie przez subagent-driven-development: wykonawca i recenzent na zadanie, na końcu przegląd całej gałęzi. Testy przed kodem tam, gdzie jest logika.

**Wspólne granice:** kod w `src/features/assistant` (dopisany do `done` w `scripts/english/glossary.json`), teksty po polsku, bez importów z `vault` i `passwords`. API `ai` sprawdzać w `node_modules/ai/docs`, Next.js w `node_modules/next/dist/docs`.

## PR 1, `feat/assistant-data`: baza i plan Ultra

1. Migracja `20270103100000_assistant.sql` z testem `assistant.test.sql`: kolumna `assistant_enabled` ze strażnikiem, plan `ultra`, pięć tabel z RLS, `reserve_assistant_request`, zwrot i zamknięcie rezerwacji tylko dla `service_role`. Rezerwacja starsza niż 5 minut nie blokuje następnego pytania.
2. Typy bazy. `limits.ts` asystenta (30/300/1000, analizy 100, plany 1/8/30) z testem zgodności z migracją.
3. `ultra` we wszystkich miejscach, które znają `free | pro`: `load-plan`, `plan-view`, `settings-tabs`, `account-popover`, `app-sidebar`, `module-menu`, `habits-archive` i krok startu `onboarding/[krok]/page.tsx`, gdzie `plan !== "pro"` uznałby Ultra za Free. Wspólny typ `Plan`, Ultra wszędzie bez limitów modułów.
4. Porównanie planów z kolumną Ultra i wierszami asystenta według `CMSettingsPlan*`. Na kontach bez asystenta wiersze i Ultra są ukryte. Zakup mówi, że płatności jeszcze nie ma.
5. Nowe tabele w eksporcie danych.

Kolejność: **migracja przed scaleniem kodu**, uruchamia Mejson. Stary kod działa na nowej bazie.

## PR 2, `feat/assistant-server`: odpowiedzi

1. Pakiet `ai`. `model.ts`: wybór modelu, limity tokenów, nieprzechowywanie danych, Unia i tylko Bedrock albo Vertex, `ASSISTANT_MOCK=1` dla testów.
2. `sources.ts`: lista źródeł, zgoda i moduły konta. `context/<źródło>.ts`: czyste funkcje z danych istniejących loaderów na ponumerowane fakty, z testami i przycinaniem do limitu znaków. `context/links.ts`: cztery zestawienia między źródłami.
3. `instructions.ts`: zasady rozmowy ze specu z 18.12 (najpierw pytanie, jedno naraz, bez pochwał na zapas, „jeszcze nie wiem” poniżej 10 nocy albo 20 bloków, zdrowie do specjalisty).
4. `citations.ts`: numery na cytaty, także przecięte w połowie strumienia; nieznane numery znikają. `check-numbers.ts`: liczby spoza faktów i tekstu użytkownika.
5. `POST /api/rozmowy`: sprawdzenie konta, rezerwacja, strumień, zapis, zwrot przy błędzie i odmowie modelu. Testy: cudza rozmowa, brak zgody, wyłączony moduł w starej rozmowie, pełny limit, błąd dostawcy, zamknięta karta, „Zatrzymaj”.
6. `scripts/assistant-eval.mjs`: 25 pytań na wymyślonych danych, raport z odpowiedziami, czasem i kosztem. Uruchomienie po dodaniu klucza przez Mejsona, **przed PR 3**; próg w specu.

## PR 3, `feat/assistant-chat`: ekran Rozmów

1. `@ai-sdk/react` i klocki rozmowy z ui.shadcn.com tam, gdzie pasują do makiety. Nie nadpisywać `globals.css` i istniejących `ui/*`.
2. `/rozmowy` i `/rozmowy/[id]`: lista z grupami, szukaniem, podglądem i „Nową odpowiedzią”; konto bez asystenta dostaje 404. „Rozmowy” w pasku bocznym.
3. Pierwsze uruchomienie (`CMChatStart`) z zapisem zgody.
4. Rozmowa: wiadomości, cytaty, źródła z animacją, kopiowanie, ocena, „odpowiedz jeszcze raz”, edycja, zatrzymanie, usuwanie z potwierdzeniem.
5. Pole wiadomości: „@” i „Dane” z klawiaturą, podpowiedzi, licznik, koniec limitu, błąd, głęboka analiza na jedno pytanie.
6. Za mało danych (`CMChatEmpty`) bez przycisku powrotu, który dojdzie w etapie 4.
7. e2e: zgoda, pytanie, odpowiedź z cytatem, przeładowanie, usunięcie.

## PR 4, `feat/assistant-settings`: Ustawienia → Asystent

1. Zakładka `asystent`: dostawca, limit, dane, historia. Autozapis jak w pozostałych.
2. Wyłączenie modułu działa od następnego pytania, także w starych rozmowach; test.
3. Usunięcie całej historii z potwierdzeniem.

Każdy PR: `test`, `typecheck` i `lint` lokalnie, zrzuty obok makiet przy 1440 i 1920 px, zielone CI, wpis w dzienniku. PR 2–4 powstają jeden na drugim, scalanie po kolei na „scal do main”.

**Na żywo do obejrzenia po etapie 1:** pierwsze uruchomienie, pytanie z dwoma źródłami i cytatem, limit, wyłączenie modułu w Ustawieniach, głęboka analiza po nadaniu Ultra.
