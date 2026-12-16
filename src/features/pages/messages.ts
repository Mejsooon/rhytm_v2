// Wspólny komunikat błędu zapisu w funkcji stron (toasty i akcje serwera)
export const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

// Przywrócenie z Kosza dawnej strony „Strony WWW”, gdy na koncie jest już druga taka (jedna żywa na konto)
export const MODUL_JUZ_JEST = "Masz już taką stronę z dawnego katalogu. Usuń ją, żeby przywrócić tę z Kosza.";

// Zapis Sekretu odrzucony, bo sejf ma już inną generację (zmiana w innej karcie)
export const SEJF_ZMIENIL_SIE = "Sejf zmienił się w innej karcie. Odblokuj go ponownie.";
// Zapis Sekretu bez odblokowanego sejfu (nie ma czym zaszyfrować)
export const SEJF_ZABLOKOWANY = "Nie zapisano. Sejf musi być odblokowany.";
// Zapis Sekretu odrzucony, bo szyfrogram przekracza 8192 znaki (limit także w bazie)
export const SEKRET_ZA_DLUGI = "Nie zapisano. Tekst jest za długi.";

// Zapis wiersza z nieaktualną wersją (zmieniony lub usunięty w innej karcie)
export const WPIS_ZMIENIONY = "Ten wpis zmienił się w innej karcie. Sprawdź go i spróbuj ponownie.";

// Strony użytkownika
export const WIERSZA_NIE_MA = "Tego wiersza już nie ma. Odśwież stronę.";
export const TRESC_ZMIENIONA = "Ta treść zmieniła się w innej karcie. Skopiuj swój tekst i odśwież stronę.";

export const STRONY_NIE_MA = "Tej strony już nie ma. Odśwież ekran.";
export const STRONA_ZMIENIONA = "Ta strona zmieniła się w innej karcie. Skopiuj swój tekst i odśwież stronę.";

export const ZA_DUZO_OPCJI = "Kolumna może mieć najwyżej 100 opcji.";

// Akcje na wielu wierszach naraz (limit 500) i import CSV (limit 5000 wierszy)
export const ZA_DUZO_WIERSZY = "Zaznacz najwyżej 500 wierszy naraz.";
export const IMPORT_ZA_DUZO = "Plik ma za dużo wierszy. Maksymalnie 5000.";
export const IMPORT_HASLA = "Do strony Hasła nie można importować CSV.";
