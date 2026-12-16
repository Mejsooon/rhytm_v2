// Sceny panelu obok formularzy konta (CMLoginBoard): co ma pokazać tydzień 3D i jaki tekst stoi nad nim.

// Postawy ludzika
export type Pose = "stoi" | "siedzi" | "zakrywa" | "zerka" | "macha" | "smutny" | "radosc" | "mysli" | "czeka";

// Cel sceny; płótno samo dochodzi do niego ruchem. Siatki mają 4 rzędy (Trening, Sen, Skupienie, Nawyki) po 7 dni.
export type WeekTarget = {
  heights: number[][];
  // 1 = pełny kolor, 0 = szary
  colors: number[][];
  // Na którym klocku stoi ludzik: [dzień, rząd]
  position: [number, number];
  pose: Pose;
  // Zmiana na wartość różną od 0 to skok i fala przez tydzień
  jump?: number;
  // Fala wraca co kilka sekund
  celebrate?: boolean;
  // Błąd w formularzu: ludzik nie reaguje na pola
  wrong?: boolean;
  // Cyfry na klockach zamiast dni tygodnia
  code?: string;
  // Klocek z kopertą: [dzień, rząd]
  envelope?: [number, number];
  oldEnvelope?: boolean;
};

export type AuthScene = {
  title: string;
  // Ostatnie słowa tytułu na pomarańczowo
  accent?: string;
  text: string;
  note?: string;
  week: WeekTarget;
};

const FULL = [
  [0, 1, 0, 0.95, 0, 0.85, 0],
  [0.95, 0.62, 0.8, 1, 0.9, 0.75, 1],
  [0.8, 0.9, 0.42, 0.95, 0.7, 0.35, 0.3],
  [0.75, 0.7, 0.5, 0.85, 0.9, 0.8, 0.95],
];
const grid = (fn: (row: number, day: number, full: number) => number) =>
  FULL.map((r, row) => r.map((v, day) => fn(row, day, v)));
const FLAT = (n: number) => grid(() => n);
const week = (o: Partial<WeekTarget>): WeekTarget => ({ heights: FULL, colors: FLAT(1), position: [2, 2], pose: "siedzi", ...o });

// `left` i `total` w sekundach: dni odzyskują kolor razem z odliczaniem blokady
export function loginScene({ error = false, left = 0, total = 300, jump = false }: { error?: boolean; left?: number; total?: number; jump?: boolean } = {}): AuthScene {
  if (left > 0) {
    const done = (1 - left / total) * 7;
    return {
      title: "Chwila przerwy.",
      text: "Tydzień odzyskuje kolory razem z czasem blokady. Potem spróbujesz jeszcze raz.",
      week: week({ pose: "czeka", colors: grid((_, day) => (day < done ? 1 : 0)) }),
    };
  }
  return {
    title: "Twój tydzień czeka na ",
    accent: "Ciebie.",
    text: "Trening, sen, skupienie i nawyki w jednym miejscu.",
    week: error
      ? week({ pose: "smutny", wrong: true, heights: grid((row, day, v) => (row === 2 && day === 2 ? 0.12 : v)) })
      : week({ jump: jump ? 1 : 0 }),
  };
}

// Każdy spełniony warunek (e-mail, długość hasła, litera z cyfrą, regulamin) układa jeden rząd
export const registerScene = (rows: boolean[]): AuthScene => ({
  title: "Tydzień zaczyna się od ",
  accent: "Ciebie.",
  text: "Na razie jest pusty. Każde wypełnione pole układa nowy rząd.",
  week: week({ pose: "macha", heights: grid((row, _, v) => (rows[row] ? v : 0)) }),
});

export function codeScene({ code, error = null, expired = false }: { code: string; error?: "short" | "bad" | null; expired?: boolean }): AuthScene {
  if (expired) {
    return {
      title: "Ten kod już nie działa.",
      text: "Kody wygasają po godzinie. Nowy kod unieważni ten ze starej wiadomości.",
      week: week({ code: "······", position: [6, 2], pose: "czeka", heights: grid((row, day) => (row === 2 && day < 6 ? 0.3 : 0)), colors: FLAT(0) }),
    };
  }
  const bad = error === "bad";
  return {
    title: "Sześć cyfr, ",
    accent: "sześć klocków.",
    text: "Przepisz kod z e-maila albo wklej cały naraz.",
    note: "Kod działa godzinę i tylko raz. Nie podawaj go nikomu, nawet nam.",
    week: week({
      code,
      position: [Math.min(6, code.length), 2],
      pose: error ? "smutny" : "stoi",
      wrong: error !== null,
      heights: grid((row, day) => (row === 2 && day < code.length ? (bad ? 0.3 : 0.7) : 0)),
      colors: FLAT(bad ? 0.25 : 1),
    }),
  };
}

export const resetScene = (sent: boolean): AuthScene =>
  sent
    ? {
        title: "Mail już leci.",
        text: "Kliknij przycisk w wiadomości. Nie widzisz jej? Zajrzyj do spamu albo do zakładki Oferty.",
        note: "Link działa godzinę i tylko raz. Jeśli to nie Ty, zignoruj wiadomość.",
        week: week({ colors: FLAT(0), pose: "macha", envelope: [3, 2] }),
      }
    : {
        title: "Zdarza się każdemu.",
        text: "Reset hasła do konta nie dotyka danych ani sejfu.",
        note: "Ten sam komunikat widzi każdy, więc nikt nie sprawdzi, czy masz u nas konto.",
        week: week({ colors: FLAT(0), pose: "mysli" }),
      };

// Każdy spełniony warunek nowego hasła oddaje kolor jednemu rzędowi
export const newPasswordScene = (rows: boolean[]): AuthScene => ({
  title: "Ostatni krok.",
  text: "Po zmianie hasła wylogujemy pozostałe urządzenia.",
  note: "Sejf z hasłami zostaje bez zmian. Otworzysz go jak dotąd, swoim hasłem głównym.",
  week: week({ pose: "stoi", colors: grid((row) => (rows[row] ? 1 : 0)) }),
});

export const confirmedScene = (): AuthScene => ({
  title: "Konto aktywne.",
  text: "Zostały 2 minuty konfiguracji: cele, pierwszy dzień i jeden nawyk.",
  note: "Wszystko zmienisz później w Ustawieniach.",
  week: week({ pose: "stoi", celebrate: true }),
});

export const expiredScene = (resent: boolean): AuthScene =>
  resent
    ? {
        title: "Nowy link już leci.",
        text: "Otwórz wiadomość i kliknij przycisk. Link działa godzinę.",
        week: week({ colors: FLAT(0), envelope: [3, 2], pose: "macha" }),
      }
    : {
        title: "Ten link już nie działa.",
        text: "Linki są ważne godzinę i działają tylko raz.",
        week: week({ colors: FLAT(0), envelope: [3, 2], oldEnvelope: true, pose: "czeka" }),
      };

// `date` = „25.12”; bez daty (błąd odczytu) zdania bez niej
export const deletionScene = (date: string | null): AuthScene => ({
  title: "Masz 30 dni na zmianę decyzji.",
  text: date ? `Do ${date} wszystko jest na miejscu. Potem danych nie da się odzyskać.` : "Do tego czasu wszystko jest na miejscu. Potem danych nie da się odzyskać.",
  note: date ? `Konto, wszystkie strony i sejf. Eksport danych zrób przed ${date}.` : "Konto, wszystkie strony i sejf. Eksport danych zrób wcześniej.",
  week: week({ pose: "smutny", colors: FLAT(0), heights: grid((_row, _day, v) => v * 0.45) }),
});

export const restoredScene = (): AuthScene => ({
  title: "Witaj z powrotem.",
  text: "Strony, treningi, nawyki i sejf są na miejscu. Nic nie trzeba importować.",
  week: week({ jump: 2 }),
});

// Scena na wejście, zanim strona poda stan formularza (ten sam tekst w HTML z serwera)
export function defaultScene(path: string): AuthScene {
  switch (path) {
    case "/rejestracja":
      return registerScene([]);
    case "/reset-hasla":
      return resetScene(false);
    case "/nowe-haslo":
      return newPasswordScene([]);
    case "/potwierdzono":
      return confirmedScene();
    case "/link-wygasl":
      return expiredScene(false);
    case "/konto-usuniete":
      return deletionScene(null);
    default:
      return loginScene();
  }
}
