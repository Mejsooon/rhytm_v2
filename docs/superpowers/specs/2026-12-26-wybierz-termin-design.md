# Okno „Wybierz termin” i „Duplikuj”

Makieta zaakceptowana przez Mejsona 26.12.2026: `CMPickSlot` i plansze `CMCalendarBlock`, `CMCalendarWorkout`, `CMSlotDuplicate`, `CMSlotMove`, `CMSlotClash`.

**Cel:** przenoszenie i duplikowanie działa tak samo wszędzie i zawsze ustawia dzień razem z godziną.

**Rozważone drogi:**
- jedno okno z siatką tygodnia (wybrane): nie gubi ekranu, z którego się przyszło, i widać w nim zajęte godziny;
- przejście na stronę Kalendarza i kliknięcie tam: gubi miejsce, trudno się wycofać;
- samo pole godziny obok dni: najmniej kodu, ale nie widać, co jest zajęte.

**Zasady:**
- przeniesienie zachowuje długość; blok cykliczny przenosi tylko ten dzień, serię zmienia „Edytuj”;
- kopia bloku jest jednorazowa, z własnymi zadaniami do zrobienia; zadania z projektu zostają przy oryginale;
- kopia treningu trafia do planu bez wyników i notatki i nie zajmuje dnia szablonu;
- zajęty termin ostrzega, miniony jest zablokowany; blok nie przechodzi przez północ, trening może;
- zrobione można tylko zduplikować; każda zmiana ma „Cofnij”.

**Kod:**
- `calendar/slot-model.ts` (liczenie), `calendar/slot-dialog.tsx` (okno), `loadSlotBusy` w `calendar/actions.ts` (zajęte godziny na 14 dni);
- `duplicateSession` w `sport/session-actions.ts`; bloki kopiuje istniejące `createBlock`;
- podpięcie: Kalendarz (blok, trening, „niezrobione?”), Sport (kafelek tygodnia, historia, „niezrobiony?”, podsumowanie siłowni), Dziś („niezrobione?”, „Wybierz w kalendarzu”, wniosek).

**Bez zmian:** szybkie propozycje, podsumowanie dnia, „Zakończ”, posiłki, punkty wyjazdu. Baza i telefon bez zmian.
