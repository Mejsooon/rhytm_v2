// Shared by the forms (client) and the server.

export const PASSWORD_MIN_LENGTH = 10;

export function checkPasswordRules(password: string): {
  minLength: boolean;
  lettersAndDigits: boolean;
} {
  return {
    minLength: password.length >= PASSWORD_MIN_LENGTH,
    lettersAndDigits: /\p{L}/u.test(password) && /\d/.test(password),
  };
}

/** Names shorter than 3 characters are not checked: "a@b.pl" would forbid the letter "a". */
export function withoutEmailName(password: string, email: string): boolean {
  const name = email.trim().toLowerCase().split("@")[0];
  return password !== "" && (name.length < 3 || !password.toLowerCase().includes(name));
}

/** 0–4: one point per met rule (length, letters with digits, no e-mail name), plus 1 for length ≥ 14 or a special character. */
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
