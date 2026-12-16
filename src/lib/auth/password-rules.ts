// Czysta logika reguł hasła — współdzielona przez formularze (klient) i serwer.

export const PASSWORD_MIN_LENGTH = 10;

/** Sprawdza reguły hasła, które da się ocenić lokalnie (bez sieci). */
export function checkPasswordRules(password: string): {
  minLength: boolean;
  lettersAndDigits: boolean;
} {
  return {
    minLength: password.length >= PASSWORD_MIN_LENGTH,
    lettersAndDigits: /\p{L}/u.test(password) && /\d/.test(password),
  };
}

/** Hasło nie zawiera części e-maila sprzed „@”. Krótszych niż 3 znaki nie sprawdzamy: „a@b.pl” zabraniałoby litery „a”. */
export function withoutEmailName(password: string, email: string): boolean {
  const nazwa = email.trim().toLowerCase().split("@")[0];
  return password !== "" && (nazwa.length < 3 || !password.toLowerCase().includes(nazwa));
}

/**
 * Siła hasła 0–4 (CMLoginBoard): liczba spełnionych reguł (długość, litery+cyfry, bez nazwy z e-maila)
 * plus 1 punkt za długość ≥ 14 albo znak specjalny. Pusty string = 0.
 */
export function passwordStrength(
  password: string,
  email: string,
): 0 | 1 | 2 | 3 | 4 {
  if (password === "") return 0;
  const rules = checkPasswordRules(password);
  let score = 0;
  if (rules.minLength) score += 1;
  if (rules.lettersAndDigits) score += 1;
  if (withoutEmailName(password, email)) score += 1;
  if (password.length >= 14 || /[^\p{L}\d]/u.test(password)) score += 1;
  return score as 0 | 1 | 2 | 3 | 4;
}
