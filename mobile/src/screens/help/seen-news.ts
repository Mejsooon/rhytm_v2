import { useEffect, useState } from "react";

import { storage } from "~/auth/storage";

// The phone has news of its own: the web also lists what concerns only a laptop. The newest on top.
export const NEWS = [
  { date: "2026-12-11", title: "Nowy ekran Dziś", description: "Tryby dnia, szybkie dodawanie, przenoszenie bloków i podsumowanie dnia." },
  { date: "2026-12-08", title: "Dziś z potwierdzaniem bloków", description: "Zakończone bloki czekają na Twoje „zrobione” lub „niezrobione”." },
  { date: "2026-11-27", title: "Kosz i nowe Ustawienia", description: "Przywracanie usuniętych stron i wierszy, ustawienia sejfu." },
  { date: "2026-11-24", title: "Subskrypcje z odnowieniami w Kalendarzu", description: "Przypomnienie dzień przed odnowieniem." },
  { date: "2026-11-22", title: "Strony 2.0", description: "Filtr, sortowanie, karty i podsumowania w każdej tabeli." },
  { date: "2026-11-16", title: "Hasła w zaszyfrowanym sejfie", description: "Szyfruje je hasło główne, które znasz tylko Ty." },
];

const FILE = "news-seen";
// On a phone that has not opened the news yet
const FIRST = "2026-11-27";

// The date of the newest item seen on this phone; null while it is read
const read = () => storage.getItem(FILE).then((saved) => saved ?? FIRST, () => null);

export function useHasNews(isFocused: boolean): boolean {
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    if (isFocused) void read().then(setSeen);
  }, [isFocused]);
  return seen !== null && NEWS[0].date > seen;
}

// What was new when the screen opened stays marked until it closes
export function useNewsOnce(): string | null {
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    void read().then((date) => {
      setSeen(date);
      if (date !== null && date < NEWS[0].date) void storage.setItem(FILE, NEWS[0].date).catch(() => {});
    });
  }, []);
  return seen;
}
