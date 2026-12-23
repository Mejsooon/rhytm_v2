export type Pose = "watch" | "cover" | "peek" | "sleep" | "sad" | "wave";

// What the landscape should reach; the canvas animates towards it
export type LandscapeTarget = {
  // 0 = night, 0.5 = dawn, 1 = day
  progress: number;
  // Outside the fields; in a field the figure watches or covers its eyes
  pose: Pose;
  // The form has an error, so the figure ignores the fields and shakes its head
  wrong?: boolean;
  // A change to a value other than 0 makes the figure jump and the day break
  jump?: number;
};

export type AuthScene = {
  title: string;
  text: string;
  note?: string;
  landscape: LandscapeTarget;
};

const share = (met: boolean[]) => met.filter(Boolean).length / 4;

// `left` and `total` in seconds: the sun comes up as the lock counts down
export function loginScene({
  emailOk = false,
  hasPassword = false,
  error = false,
  left = 0,
  total = 300,
  jump = false,
}: { emailOk?: boolean; hasPassword?: boolean; error?: boolean; left?: number; total?: number; jump?: boolean } = {}): AuthScene {
  if (left > 0) {
    return {
      title: "Chwila przerwy",
      text: "Słońce wstaje razem z odliczaniem. Potem spróbujesz jeszcze raz.",
      landscape: { progress: Math.max(0, 1 - left / total) * 0.6, pose: "sleep" },
    };
  }
  return {
    title: "Twój dzień już czeka",
    text: "Plan, trening, sen i pieniądze są tam, gdzie były.",
    landscape: error
      ? { progress: 0.42, pose: "sad", wrong: true }
      : { progress: 0.66 + (emailOk ? 0.16 : 0) + (hasPassword ? 0.1 : 0), pose: "watch", jump: jump ? 1 : 0 },
  };
}

// Four conditions: e-mail, password length, letter with digit, terms
export const registerScene = (met: boolean[]): AuthScene => ({
  title: "Zacznij nowy dzień",
  text: "Z każdym wypełnionym polem słońce jest wyżej.",
  landscape: { progress: 0.06 + 0.84 * share(met), pose: "wave" },
});

export function codeScene({ code, error = null, expired = false }: { code: string; error?: "short" | "bad" | null; expired?: boolean }): AuthScene {
  if (expired) {
    return {
      title: "Ten kod już nie działa",
      text: "Kody wygasają po godzinie. Nowy kod unieważni ten ze starej wiadomości.",
      note: "Kliknij „Wyślij nowy kod”. Przyjdzie na ten sam adres.",
      landscape: { progress: 0.14, pose: "sleep" },
    };
  }
  return {
    title: "Sześć cyfr do wschodu",
    text: "Przepisz kod z e-maila albo wklej cały naraz.",
    note: "Kod działa godzinę i tylko raz. Nie podawaj go nikomu, nawet nam.",
    landscape: {
      progress: error === "bad" ? 0.3 : 0.34 + code.length * 0.1,
      pose: error ? "sad" : "watch",
      wrong: error !== null,
    },
  };
}

export const resetScene = (sent: boolean, emailOk = false): AuthScene =>
  sent
    ? {
        title: "Mail już leci",
        text: "Kliknij przycisk w wiadomości. Nie widzisz jej? Zajrzyj do spamu albo do zakładki Oferty.",
        note: "Link działa godzinę i tylko raz. Jeśli to nie Ty, zignoruj wiadomość.",
        landscape: { progress: 0.5, pose: "wave" },
      }
    : {
        title: "Zdarza się każdemu",
        text: "Reset hasła do konta nie dotyka danych ani sejfu.",
        note: "Ten sam komunikat widzi każdy, więc nikt nie sprawdzi, czy masz u nas konto.",
        landscape: { progress: emailOk ? 0.5 : 0.3, pose: "watch" },
      };

// Four conditions: three requirements and the repeated password
export const newPasswordScene = (met: boolean[]): AuthScene => ({
  title: "Ostatni krok",
  text: "Po zmianie hasła wylogujemy pozostałe urządzenia.",
  note: "Sejf z hasłami zostaje bez zmian. Otworzysz go jak dotąd, swoim hasłem głównym.",
  landscape: { progress: 0.5 + 0.45 * share(met), pose: "watch" },
});

export const linkScene = (): AuthScene => ({
  title: "Jeszcze jedno kliknięcie",
  text: "Potwierdź, że to Ty otwierasz ten link.",
  note: "Link działa godzinę i tylko raz.",
  landscape: { progress: 0.6, pose: "watch" },
});

export const confirmedScene = (): AuthScene => ({
  title: "Dzień dobry",
  text: "Konto działa. Zostały 2 minuty konfiguracji: moduły i pierwsze bloki na dziś.",
  landscape: { progress: 1, pose: "wave" },
});

// Two boxes: the age and the voluntary consent
export const startScene = (age = false, health = false): AuthScene => ({
  title: "Twoje dane, Twoja decyzja",
  text: "Zgodę na dane o zdrowiu zmienisz w Ustawieniach, kiedy chcesz.",
  landscape: { progress: 0.5 + (age ? 0.3 : 0) + (health ? 0.1 : 0), pose: "watch" },
});

export const expiredScene = (resent: boolean): AuthScene =>
  resent
    ? {
        title: "Nowy link już leci",
        text: "Otwórz wiadomość i kliknij przycisk. Link działa godzinę.",
        landscape: { progress: 0.5, pose: "wave" },
      }
    : {
        title: "Ten link już nie działa",
        text: "Linki są ważne godzinę i działają tylko raz.",
        landscape: { progress: 0.14, pose: "sleep" },
      };

// `date` = "25.12"; null after a read error
export const deletionScene = (date: string | null): AuthScene => ({
  title: "Masz 30 dni na zmianę decyzji",
  text: date ? `Do ${date} wszystko jest na miejscu. Potem danych nie da się odzyskać.` : "Do tego czasu wszystko jest na miejscu. Potem danych nie da się odzyskać.",
  note: date ? `Konto, wszystkie strony i sejf. Eksport danych zrób przed ${date}.` : "Konto, wszystkie strony i sejf. Eksport danych zrób wcześniej.",
  landscape: { progress: 0.3, pose: "sad" },
});

export const restoredScene = (): AuthScene => ({
  title: "Witaj z powrotem",
  text: "Strony, treningi, nawyki i sejf są na miejscu. Nic nie trzeba importować.",
  landscape: { progress: 1, pose: "watch", jump: 2 },
});

// The browser tab after signing in with Google in the desktop app
export const desktopScene = (ok: boolean): AuthScene =>
  ok
    ? {
        title: "Już prawie",
        text: "Twój dzień czeka w aplikacji.",
        landscape: { progress: 0.84, pose: "wave" },
      }
    : {
        title: "Spróbujmy jeszcze raz",
        text: "Twoje dane są na miejscu, nic się nie zmieniło.",
        landscape: { progress: 0.3, pose: "sad" },
      };

// Scene before the page reports its form state; the server HTML has the same text
export function defaultScene(path: string): AuthScene {
  switch (path) {
    case "/rejestracja":
      return registerScene([]);
    case "/reset-hasla":
      return resetScene(false);
    case "/nowe-haslo":
      return newPasswordScene([]);
    case "/potwierdz":
      return linkScene();
    case "/potwierdzono":
      return confirmedScene();
    case "/auth/desktop":
      return desktopScene(true);
    case "/zanim-zaczniesz":
      return startScene();
    case "/link-wygasl":
      return expiredScene(false);
    case "/konto-usuniete":
      return deletionScene(null);
    default:
      return loginScene();
  }
}
