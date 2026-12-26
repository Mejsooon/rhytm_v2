// A local strength meter for the master password. It runs only in the browser, the password goes nowhere.

// The minimum strength the forms for setting and changing the password accept ("Mocne")
export const MASTER_MIN_STRENGTH = 3;

// Words and keyboard patterns that password lists start with, written after the LEET change ("1qaz" = "iqaz"); a word
// here counts as one character.
// shortcut: a short hand-made list, replace it with a full password dictionary when the vault gets more users
const COMMON =
  "password passw haslo administrator admin login welcome witaj letmein iloveyou kochamcie kocham secret tajne sekret " +
  "master glowne dragon smok monkey malpa football baseball pilka polska poland warszawa krakow gdansk poznan wroclaw " +
  "legia sunshine princess ksiezniczka shadow superman batman pokemon minecraft starwars trustno whatever freedom " +
  "computer komputer internet google facebook samsung iphone humaday rhytm rytm sejf vault test " +
  "qwertyuiop qwerty qwertz asdfghjkl asdfgh asdf zxcvbnm zxcvbn zxcv qazwsx iqaz 2wsx qaz wsx edc " +
  "misiek misia kasia basia asia ania anna zosia maria magda natalia karolina monika marcin michal mateusz maciek " +
  "bartek tomek pawel piotr kamil lukasz adrian damian dawid daniel jakub kuba mikolaj krzysiek michael jessica ashley " +
  "charlie jordan thomas styczen luty marzec kwiecien czerwiec lipiec sierpien wrzesien pazdziernik listopad grudzien " +
  "poniedzialek wiosna lato jesien zima summer winter spring autumn";
const COMMON_WORDS = new RegExp(COMMON.split(" ").sort((a, b) => b.length - a.length).join("|"), "g");
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };
const MIN_UNPREDICTABLE = 8;

// How many characters are left when every common word, year, sequence ("1234", "cba") and repetition counts as one
function unpredictableLength(pw: string): number {
  const text = pw.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ł", "l").replace(/(19|20)\d\d/g, "·");
  const characters = [...text];
  const step = (i: number) => (characters[i + 1]?.codePointAt(0) ?? NaN) - characters[i].codePointAt(0)!;
  let shortened = "";
  for (let start = 0; start < characters.length; ) {
    let end = start;
    if (Math.abs(step(start)) <= 1) while (step(end) === step(start)) end++;
    const isSequence = end - start >= 2;
    shortened += isSequence ? "·" : characters[start];
    start = isSequence ? end + 1 : start + 1;
  }
  const words = shortened.replace(/[013457@$]/g, (c) => LEET[c]).replace(COMMON_WORDS, "·");
  return [...words.replace(/(.+?)\1+/gu, "$1")].length;
}

// 0 = "Za krótkie", 1 = "Słabe", 2 = "Średnie", 3 = "Mocne", 4 = "Bardzo mocne"
export function masterPasswordStrength(pw: string): 0 | 1 | 2 | 3 | 4 {
  // Length in code points (an emoji = 1 character, not 2 UTF-16 units)
  const length = [...pw].length;

  if (length < 12) return 0;
  if (unpredictableLength(pw) < MIN_UNPREDICTABLE) return 1;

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
