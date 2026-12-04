// Termin trwałego usunięcia konta: pg_cron (codziennie 03:41 UTC) usuwa konta z prośbą starszą niż 30 dni,
// więc konto znika przy pierwszym uruchomieniu po upływie 30 dni. Zwraca znacznik czasu (ms) albo null
// dla niepoprawnej daty prośby. Wspólne dla ekranu przywracania i panelu strony /konto-usuniete.
export const DZIEN_MS = 24 * 60 * 60 * 1000;

export function terminUsuniecia(requestedAt: string): number | null {
  const prosba = new Date(requestedAt).getTime();
  if (Number.isNaN(prosba)) return null;
  const granica = new Date(prosba + 30 * DZIEN_MS);
  const usuniecie = Date.UTC(
    granica.getUTCFullYear(),
    granica.getUTCMonth(),
    granica.getUTCDate(),
    3,
    41,
  );
  return usuniecie <= granica.getTime() ? usuniecie + DZIEN_MS : usuniecie;
}
