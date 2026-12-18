export const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

// Restoring an old catalog page while the account already has another one (one live per account)
export const MODULE_EXISTS = "Masz już taką stronę z dawnego katalogu. Usuń ją, żeby przywrócić tę z Kosza.";

// The vault already has another generation (changed in another tab)
export const VAULT_CHANGED = "Sejf zmienił się w innej karcie. Odblokuj go ponownie.";
// The vault is locked, so there is nothing to encrypt with
export const VAULT_LOCKED = "Nie zapisano. Sejf musi być odblokowany.";
// The ciphertext exceeds 8192 characters (the database has the same limit)
export const SECRET_TOO_LONG = "Nie zapisano. Tekst jest za długi.";

// The row version is outdated (changed or deleted in another tab)
export const ROW_CHANGED = "Ten wpis zmienił się w innej karcie. Sprawdź go i spróbuj ponownie.";

export const ROW_GONE = "Tego wiersza już nie ma. Odśwież stronę.";
export const BODY_CHANGED = "Ta treść zmieniła się w innej karcie. Skopiuj swój tekst i odśwież stronę.";

export const PAGE_GONE = "Tej strony już nie ma. Odśwież ekran.";
export const PAGE_CHANGED = "Ta strona zmieniła się w innej karcie. Skopiuj swój tekst i odśwież stronę.";

export const TOO_MANY_OPTIONS = "Kolumna może mieć najwyżej 100 opcji.";

export const TOO_MANY_ROWS = "Zaznacz najwyżej 500 wierszy naraz.";
export const IMPORT_TOO_LARGE = "Plik ma za dużo wierszy. Maksymalnie 5000.";
export const NO_PASSWORDS_IMPORT = "Do strony Hasła nie można importować CSV.";
