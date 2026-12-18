// A request to open a dialog on Today (from ⌘K, shortcuts and the full form of quick add). The marker in sessionStorage
// means that the address alone, opened from outside, does not create a workout. The action names are used in the
// address ("?szybko=").
export const QUICK_ACTIONS = ["blok", "dodaj", "trening", "aktywnosc", "nawyk", "bieg", "sen"] as const;

export type QuickAction = (typeof QUICK_ACTIONS)[number];

const STORAGE_KEY = "rhytm_szybko";

export function quickHref(action: QuickAction, text = ""): string {
  try {
    sessionStorage.setItem(STORAGE_KEY, text);
  } catch {
    // Storage blocked: the dialog opens without the text
  }
  return `/dzis?szybko=${action}`;
}

// The text of the request, or null when nobody in the app asked for anything
export function takeQuickRequest(): string | null {
  try {
    const text = sessionStorage.getItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    return text;
  } catch {
    return null;
  }
}
