// A local strength meter for the master password. It runs only in the browser, the password goes nowhere.

// The minimum strength the forms for setting and changing the password accept ("Mocne")
export const MASTER_MIN_STRENGTH = 3;

// 0 = "Za krótkie", 1 = "Słabe", 2 = "Średnie", 3 = "Mocne", 4 = "Bardzo mocne"
export function masterPasswordStrength(pw: string): 0 | 1 | 2 | 3 | 4 {
  // Length in code points (an emoji = 1 character, not 2 UTF-16 units)
  const length = [...pw].length;

  if (length < 12) return 0;

  let points = 1;
  if (length >= 16) points += 1;
  if (length >= 20) points += 1;

  // A point for each character class beyond the first: lower case, upper case, digits, others
  const classes = [/[a-ząćęłńóśźż]/, /[A-ZĄĆĘŁŃÓŚŹŻ]/, /[0-9]/, /[^a-zA-ZąćęłńóśźżĄĆĘŁŃÓŚŹŻ0-9]/].filter((re) =>
    re.test(pw),
  ).length;
  if (classes > 1) points += classes - 1;

  return Math.min(4, points) as 1 | 2 | 3 | 4;
}
