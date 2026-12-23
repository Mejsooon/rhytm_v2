// A marker that a button of the app asked for what the address does (a new gym log, a deletion). The address alone,
// opened from outside, must not save or delete anything.
const STORAGE_KEY = "rhytm_sport_ask";

export function askSport(action: string): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, action);
  } catch {
    // Storage blocked: the screen treats the address as one from outside
  }
}

// Whether the app asked for exactly this; the marker works once
export function takeSportAsk(action: string): boolean {
  try {
    const asked = sessionStorage.getItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    return asked === action;
  } catch {
    return false;
  }
}
