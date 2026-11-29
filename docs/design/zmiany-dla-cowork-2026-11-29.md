# Zmiany makiet do naniesienia w kanwie „Rhytm Design” (29.11.2026)

Cel: dopasować makiety do aplikacji tam, gdzie aplikacja jest poprawna. Zmień tylko to, co niżej; nic więcej.
Gotowe pliki (wzór) są w repo `rhytm_v2`, gałąź `docs/makiety-z-aplikacji`, folder `docs/design/mockups/`.
Uwaga: kopie w repo mają `coss/coss.css` zamiast adresu `/_blob/…` — na kanwie zostaw dotychczasowy adres arkusza.

## Web Design

1. **S2Settings** — karta „Cele”: pod „Cel snu”, w tej samej kolumnie, pole „Pora snu” z wartością `23:00` (szer. 90 px).
2. **S2SettingsCalendar** — karta „Kategorie”: w każdym wierszu przed ołówkiem dodaj „↑” (Przesuń w górę),
   „↓” (Przesuń w dół) i przycisk „Ukryj” (po kliknięciu „Pokaż”). Ołówek i kosz zostają.
3. **S2SettingsVault**
   - „Blokuj po zamknięciu karty” → „Blokada po zamknięciu karty”, a zamiast przełącznika szara plakietka „Zawsze włączona”.
   - „Pytaj o hasło przy podglądzie”, opis: „Także gdy sejf jest odblokowany; dotyczy też kopiowania”.
   - „Zmień hasło główne”, opis: „Inne niż hasło do konta. Zapisane sekrety zostają bez zmian.”
   - „Zresetuj sejf”, opis: „Gdy nie masz ani hasła głównego, ani klucza odzyskiwania. Usuwa wszystkie sekrety; serwisy, loginy i URL-e zostają.”
4. **S2SettingsAccount** — „Usuń konto”: po „Przed usunięciem pobierz eksport.” dodaj „Zdjęcie profilowe usuwamy od razu.”
5. **S2WorkoutTemplates** — opis pod tytułem: „Gotowa lista ćwiczeń i serii. „Rozpocznij” tworzy trening, a wyniki z ostatniego razu widać w kolumnie „Poprzednio”.”
6. **S2NewPage** — domyślnie zaznaczona „Pusta strona” (w skrypcie `picked || 'empty'`, zapasowy wybór `list[0]`).
7. **S2Help** — usuń z menu pozycję „Centrum pomocy”.

## Mobile Design

8. **CMSettingsGeneral** — karta „Cele”: pod wierszem „Cel snu” wiersz „Pora snu” z polem `23:00`.
9. **CMSettingsAccount** — „Usuń konto”: po „Najpierw pobierz eksport.” dodaj „Zdjęcie profilowe usuwamy od razu.”
10. **CMWorkoutTemplates** — opis: „„Rozpocznij” tworzy trening; ostatnie wyniki są w kolumnie „Poprzednio”.” (zamiast „z ciężarami z ostatniego razu”).
11. **CMHelp** — usuń wiersz „Centrum pomocy”.
12. **CMSettings** — „Pomoc i opinie”, podpis: „Co nowego, pierwsze kroki, zgłoś błąd”.

## Nie zmieniać
- Płatności, faktury i ceny w ekranach planu (plan na później).
- Wymagania hasła do konta „10+ znaków, litery i cyfry” — tak działa serwer; poprawi się aplikacja.
