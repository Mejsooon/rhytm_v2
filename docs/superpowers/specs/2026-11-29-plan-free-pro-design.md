# Plan Free/Pro (pakiet 7) — projekt

## Po co
Aplikacja ma dwa plany: Free z limitami i Pro bez nich, według makiet `S2SettingsPlan`, `S2SettingsPlanPro`,
`S2LimitDialog`, `S2Sidebar`, `CMSettingsPlan`, `CMSettingsPlanPro`, `CMLimitSheet`.
Płatności nie ma — Pro nadaje ręcznie Mejson.

## Decyzje Mejsona (2026-11-29)
- Bez płatności. Cena: „Cena wkrótce” (bez kwot i bez przełącznika Miesięcznie/Rocznie).
- Istniejące konta dostają Pro, nowe startują na Free.
- Cechy Pro jak w makietach; brakujące funkcje z dopiskiem „wkrótce”.
- Limity pilnowane w bazie.

## Sposoby, które rozważyliśmy
1. **Strażnik w bazie (wybrany):** jedno miejsce dla wszystkich dróg dodawania, nie da się obejść; wymaga migracji.
2. **Sprawdzenie w Server Actions:** łatwo pominąć drogę, da się obejść zapytaniem do Supabase; migracja na pole planu i tak potrzebna.

## Baza (jedna migracja + pgTAP)
- `profiles.plan text not null` (`free` / `pro`); istniejące wiersze `pro`, domyślnie `free`.
- Użytkownik (`authenticated`) nie może zmienić `plan` — wyzwalacz. Zmienia tylko SQL z panelu / `service_role`.
- Limity Free:

| Co | Limit | Liczy się | Blokowane drogi |
|---|---|---|---|
| Strony | 5 | bez systemowej strony Hasła i bez kosza | nowa, z szablonu, duplikat, przywrócenie z kosza |
| Nawyki | 10 | bez zarchiwizowanych (najnowsza wersja `paused`) | nowy, przywrócenie z archiwum (także cofnięcie tego samego dnia) |
| Szablony treningów | 3 | wszystkie | nowy, zapis treningu jako szablon, duplikat |

- Blokowane jest tylko dodanie ponad limit. Edycja i usuwanie tego, co już jest, zawsze działa, także gdy konto
  jest ponad limitem (po powrocie z Pro). Nic nie znika i nic nie staje się tylko do odczytu.
- Odmowa ma rozpoznawalny błąd z rodzajem limitu (strony / nawyki / szablony).
- Równoległe dodania nie przeskakują limitu (blokada na użytkownika w transakcji).

## Aplikacja
- **Okno limitu** (web: okno, telefon: arkusz): tytuł „Masz już 5 z 5 stron” itd., tabela Free/Pro z wyróżnionym
  wierszem, „Nie teraz” i „Przejdź na Pro” (prowadzi do ekranu planu). Pokazuje się, gdy baza odmówi.
- **Ekran „Plan i płatności”** (`/ustawienia/plan`):
  - Free: wykorzystanie 3 limitów, porównanie planów, „Cena wkrótce”; „Przejdź na Pro” pokazuje
    „Płatności będą dostępne wkrótce.”;
  - Pro: „rhytm Pro aktywny” i wykorzystanie „bez limitu”. Bez metody płatności, faktur, anulowania i „Przywróć zakupy”.
- **„Wkrótce”:** import treningów z Garmin i Amazfit, plany treningowe od trenera, pełna historia statystyk
  (historii we Free na razie nie skracamy).
- **Pasek boczny:** karta „Plan Free · x / 5 stron · Przejdź na Pro” albo „rhytm Pro aktywny”.
- **Telefon:** wiersz „Plan i płatności” w indeksie Ustawień.

## Poza zakresem
Płatności (Stripe/Przelewy24), ceny, faktury, anulowanie, skracanie historii, import z zegarków, Trener.

## Kolejność wdrożenia
1. Zielone CI na `feat/plan-pro`.
2. Mejson uruchamia migrację (`pnpm exec supabase db push --remote`) — nic nie usuwa.
3. Scalenie do `main` (seria „nowe makiety”: Claude scala sam po zielonym CI i potwierdzeniu migracji).

Nadanie Pro ręcznie (panel Supabase, SQL):

```sql
update public.profiles as p set plan = 'pro'
where p.user_id = (select u.id from auth.users as u where u.email = '<e-mail>');
```

## Zostawione wykonawcy
Kształt wyzwalaczy i kodu błędu, układ komponentów. Testy e2e, które na świeżym koncie przekraczają limity,
dostają plan `pro` przez `service_role`.
