// The list from the mockup, for tests and for comparing screenshots with it
import type { PhoneNotifications } from "@/features/phone/contract";

type Item = PhoneNotifications["items"][number];
// kind, title, body, time of day in Warsaw, day of November, url, unread?, block?
type Entry = [string, string, string, string, number, string, boolean?, string?];

const ENTRIES: Entry[] = [
  ["ask", "Jak poszło: Bieg 10 km?", "16:00–17:00 · potwierdź na Dziś", "17:00", 17, "/dzis", true, "b4"],
  ["ask", "Jak poszło: Wykład — Systemy operacyjne?", "13:00–14:30 · potwierdź na Dziś", "14:30", 17, "/dzis", true, "b3"],
  ["meal", "Odhacz obiad", "Kurczak teriyaki z ryżem", "14:30", 17, "/odzywianie"],
  ["block", "Za 5 min: Wykład — Systemy operacyjne", "Kalendarz · 13:00–14:30", "12:55", 17, "/kalendarz?widok=dzien&data=2026-11-17"],
  ["renewal", "Jutro odnowienie", "Netflix · 43,00 zł", "09:00", 17, "/strony/6b1f4b8e-1d64-4d53-8a0e-4f1f5a0f0001", true],
  ["risk", "Projekt zagrożony: Projekt z baz danych, drony", "Do zrobienia: 2 zadania · termin 20.11", "09:00", 17, "/projekty/6b1f4b8e-1d64-4d53-8a0e-4f1f5a0f0002"],
  ["sport", "Dziś w planie: Bieg 10 km", "Sport · start 16:00", "08:00", 17, "/sport"],
  ["today", "Plan na dziś", "6 bloków · 5 nawyków · 4 posiłki", "07:30", 17, "/dzis"],
  ["bedtime", "Pora się wyciszyć", "Cel snu: 8 h", "23:00", 16, "/nawyki"],
  ["habit", "Pora na: Bez telefonu po 23:00", "Przypomnienie nawyku", "22:45", 16, "/nawyki/6b1f4b8e-1d64-4d53-8a0e-4f1f5a0f0003"],
  ["summary", "Podsumuj dzień", "Zrobione 2 z 3 bloków · do potwierdzenia 1", "21:00", 16, "/dzis"],
  ["limit", "Limit przekroczony: Rozrywka", "166 z 150 zł w tym miesiącu", "18:15", 16, "/pieniadze"],
  ["ask", "Jak poszło: Matematyka — ćwiczenia?", "08:00–10:00 · potwierdź na Dziś", "10:00", 16, "/dzis", false, "a1"],
  ["streak", "Woda 2 l: 10 dni z rzędu", "Najdłuższa seria to 38 dni", "20:10", 15, "/nawyki/6b1f4b8e-1d64-4d53-8a0e-4f1f5a0f0004"],
  ["week", "Twój tydzień: 4 treningi", "4 h 1 min · 18,4 km · 2267 kcal", "19:00", 15, "/sport"],
  ["renewed", "Odnowiono: iCloud+", "Subskrypcje · 12,99 zł", "09:00", 15, "/strony/6b1f4b8e-1d64-4d53-8a0e-4f1f5a0f0001"],
  ["record", "Nowy rekord: wyciskanie na ławce", "Szacowany 1RM 84,5 kg", "18:40", 12, "/sport"],
];

export const sampleNotifications = (change: Partial<PhoneNotifications> = {}): PhoneNotifications => ({
  timezone: "Europe/Warsaw",
  clock: "24",
  items: ENTRIES.map(([kind, title, body, time, day, url, isNew, blockId], i): Item => {
    const date = `2026-11-${day}`;
    return { id: `n${i}`, kind, title, body, url, createdAt: new Date(`${date}T${time}:00+01:00`).toISOString(), isRead: !isNew, block: blockId ? { blockId, date } : null };
  }),
  ...change,
});
