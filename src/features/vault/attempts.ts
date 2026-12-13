// Licznik błędnych haseł głównych: wspólny dla kart tej przeglądarki, osobny dla konta, bez żadnych sekretów.
// Chroni przed zgadywaniem przy tym komputerze; kto ma kopię zaszyfrowanych danych, ten go obejdzie.
export const MAX_TRIES = 5;
export const LOCK_MS = 300_000;

export type Attempts = { left: number; until: number | null };

const klucz = (userId: string) => `rhytm-vault-tries:${userId}`;
// Zastępstwo, gdy localStorage nie przyjmuje zapisu; ma pierwszeństwo, bo w magazynie leży wtedy starszy stan
const pamiec = new Map<string, Attempts>();

function zapisz(userId: string, stan: Attempts): Attempts {
  try {
    localStorage.setItem(klucz(userId), JSON.stringify(stan));
    pamiec.delete(userId);
  } catch {
    pamiec.set(userId, stan);
  }
  return stan;
}

export function readAttempts(userId: string, now = Date.now()): Attempts {
  let stan: Partial<Attempts> | null | undefined = pamiec.get(userId);
  if (!stan) {
    try {
      stan = JSON.parse(localStorage.getItem(klucz(userId)) ?? "null");
    } catch {}
  }
  if (typeof stan?.until === "number") {
    if (stan.until > now) {
      // Cofnięty zegar: nowy koniec trzeba zapisać, inaczej każdy odczyt odsuwałby go dalej
      return stan.until > now + LOCK_MS ? zapisz(userId, { left: 0, until: now + LOCK_MS }) : { left: 0, until: stan.until };
    }
    // Miniona blokada znika od razu, żeby nie wróciła po cofnięciu zegara
    clearAttempts(userId);
  } else if (Number.isInteger(stan?.left) && stan!.left! > 0 && stan!.left! < MAX_TRIES) {
    return { left: stan!.left!, until: null };
  }
  return { left: MAX_TRIES, until: null };
}

export function addFailure(userId: string, now = Date.now()): Attempts {
  const stan = readAttempts(userId, now);
  if (stan.until !== null) return stan;
  return zapisz(userId, stan.left > 1 ? { left: stan.left - 1, until: null } : { left: 0, until: now + LOCK_MS });
}

export function clearAttempts(userId: string): void {
  pamiec.delete(userId);
  try {
    localStorage.removeItem(klucz(userId));
  } catch {}
}
