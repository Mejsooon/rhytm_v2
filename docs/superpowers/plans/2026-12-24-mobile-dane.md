# Telefon, pakiet 4: dane bez internetu

**Cel:** ekrany otwierają się bez internetu z ostatnio pobranymi danymi, a odhaczenia czekają w kolejce i nie giną.

**Projekt:** `docs/superpowers/specs/2026-12-24-aplikacja-mobilna-design.md`, część „Bez internetu”. Gałąź `feat/mobile-dane`. Bez migracji. Pierwszy prawdziwy ekran, który z tego korzysta, to pakiet 5 (`dzis`).

## Decyzje

1. **Zaszyfrowane pliki zamiast SQLite.** Zapis z pakietu 3 (`auth/storage.ts`) jest już szyfrowany, odporny na zabicie aplikacji i bezużyteczny w kopii zapasowej, bo klucz nie opuszcza telefonu. Baza SQLite trafiałaby na iPhonie do kopii i wymagałaby drugiej biblioteki.
2. **Jedna droga zapisu.** Odhaczenie zawsze trafia do kolejki, a kolejka od razu próbuje je wysłać. Nie ma osobnej ścieżki dla „jest internet”.
3. **Pozycja pamięta każdy stan, który mógł już dotrzeć na serwer.** Gdy odpowiedź zginie, a użytkownik cofnie zmianę, cofnięcie też musi zostać wysłane i nie może wyglądać jak konflikt.
4. **Wysłana zmiana dalej przykrywa ekran,** dopóki nie przyjdą dane pobrane po niej. Inaczej odhaczenie mignęłoby starym stanem.
5. **Czas spoza dozwolonego zakresu jest przycinany,** a nie odrzucany: przyszłość do „teraz”, starsze niż 7 dni do 7 dni. Odrzucenie skasowałoby odhaczenie.
6. **Wygaśnięcie sesji nie kasuje kolejki,** bo nikt nie ostrzegł użytkownika. Po ponownym zalogowaniu na to samo konto zmiany idą dalej. Wylogowanie z ręki pyta i kasuje; inne konto kasuje.

## Serwer

- `src/lib/time/past-moment.ts`: `pastMoment(at?)`, zakres z decyzji 5.
- `toggleTask` i `setBlockStatus`: nieobowiązkowe `at`. Web bez zmian.
- `src/features/phone/changes.ts` (wspólny z telefonem, bez Next.js): typy `PhoneChange` i `ChangeResult`, `changeKey`, `isSameState`.
- `src/features/phone/save-change.ts`: porównanie stanu i zapis przez `setHabitCheck`, `setHabitProgress`, `toggleTask`, `setBlockStatus`. Wynik: `saved`, `conflict` ze stanem z serwera, `gone`, `refused` z powodem albo `failed` (spróbuj później).
- Funkcja `saveChange` na liście `/api/telefon`, tylko dla konta `active`.

## Telefon

- `data/network.ts`: `useOnline`, `isOnline`, powrót sieci (`expo-network`, działa w Expo Go).
- `data/changes.ts`: kolejka: `change`, `useMark`, `useChanges`, `resolve`, `watchChanges`. Wysyła po zmianie, powrocie sieci, powrocie do aplikacji i starcie.
- `data/screens.ts`: `useScreen(nazwa, ...argumenty)`: najpierw kopia, potem jedno żądanie. Kopie starsze niż 30 dni znikają.
- `components/network-bar.tsx`: „Jesteś offline…” i „Znów online.” według `MToday`.
- `screens/changes/`: wybór wersji i ostrzeżenie przed wylogowaniem.

## Plansze

Wybór wersji; przycisk, który potrzebuje internetu; rzecz usunięta gdzie indziej; wylogowanie z niewysłanymi zmianami.

## Testy

- Serwer: każdy wynik `saveChange` dla nawyku, zadania i bloku; ilości i minuty; czas z przyszłości i sprzed 8 dni; błąd odczytu nie udaje usuniętej rzeczy.
- Kolejka: sklejanie, cofnięcie przed wysłaniem i po zgubionej odpowiedzi, zmiana w trakcie wysyłania, konflikt i obie odpowiedzi, przeżycie zamknięcia aplikacji, inne konto, wygasła sesja.
- Ekran: kopia bez sieci, późna odpowiedź poprzedniego konta.
- e2e: prawdziwy zapis, konflikt i czas odhaczenia przez `/api/telefon`.
