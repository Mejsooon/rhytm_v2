import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  AuthAside,
  AuthDeletionTimeline,
  AuthDevicesPreview,
  AuthInboxPreview,
  AuthMailPreview,
  AuthWeekPreview,
} from "./auth-aside";

describe("AuthAside", () => {
  it("panel podglądu: tytuł h2, ukrywany poniżej 1100 px, ilustracja aria-hidden", () => {
    render(
      <AuthAside
        pill="Kalendarz bloków"
        title="Cały tydzień na jednym ekranie."
        text="Bloki czasu."
        label="Podgląd aplikacji rhytm"
      >
        <span>ilustracja</span>
      </AuthAside>,
    );
    const panel = screen.getByRole("complementary", {
      name: "Podgląd aplikacji rhytm",
    });
    expect(panel).toHaveClass("max-[1100px]:hidden", "bg-brand-soft");
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Cały tydzień na jednym ekranie.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Kalendarz bloków")).toBeInTheDocument();
    expect(screen.getByText("ilustracja").parentElement).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});

describe("AuthWeekPreview", () => {
  it("okno kalendarza z tygodniem i chipami", () => {
    render(
      <AuthWeekPreview
        chips={[{ t: "Woda 2 l", s: "seria 12 dni", right: 40, top: 300 }]}
      />,
    );
    expect(screen.getByText("16 – 22 lis 2026")).toBeInTheDocument();
    expect(screen.getByText("wt 17")).toBeInTheDocument();
    expect(screen.getByText("19:00")).toBeInTheDocument();
    expect(screen.getByText("Woda 2 l")).toBeInTheDocument();
    expect(screen.getByText("seria 12 dni")).toBeInTheDocument();
  });
});

describe("AuthAside warianty", () => {
  it("neutralny panel (usunięcie konta) ma szare tło, a ilustracja stoi pośrodku", () => {
    render(
      <AuthAside pill="p" title="t" text="x" label="Panel" variant="neutral" stage>
        <span>ilustracja</span>
      </AuthAside>,
    );
    expect(screen.getByRole("complementary", { name: "Panel" })).toHaveClass(
      "bg-subtle",
    );
    expect(screen.getByText("ilustracja").parentElement).toHaveClass("my-auto");
  });
});

describe("ilustracje resetu hasła", () => {
  it("skrzynka: wiadomość od rhytm i chip ważności", () => {
    render(<AuthInboxPreview />);
    expect(screen.getByText("Skrzynka odbiorcza")).toBeInTheDocument();
    expect(screen.getByText("Link ważny 60 min")).toBeInTheDocument();
  });

  it("podgląd maila bez adresu użytkownika", () => {
    render(<AuthMailPreview />);
    expect(screen.getByText("Ktoś (pewnie Ty) poprosił o reset hasła do rhytm. Kliknij przycisk, żeby ustawić nowe.")).toBeInTheDocument();
    expect(screen.getByText("do: ty@example.com")).toBeInTheDocument();
  });

  it("urządzenia: jedno zostaje, dwa się wylogują, sejf bez zmian", () => {
    render(<AuthDevicesPreview />);
    expect(screen.getByText("zostaje")).toBeInTheDocument();
    expect(screen.getAllByText("wyloguje się")).toHaveLength(2);
    expect(screen.getByText("Sejf z hasłami bez zmian")).toBeInTheDocument();
  });
});

describe("AuthDeletionTimeline", () => {
  it("trzy daty osi, bez przypomnienia na e-mail", () => {
    render(
      <AuthDeletionTimeline requested="17.11 · dziś" reminder="10.12" deletion="17.12" daysLeft={30} />,
    );
    expect(screen.getByText("17.11 · dziś")).toBeInTheDocument();
    expect(screen.getByText("Zgłoszono usunięcie")).toBeInTheDocument();
    expect(screen.getByText("10.12")).toBeInTheDocument();
    expect(screen.getByText("17.12")).toBeInTheDocument();
    expect(screen.getByText("Usunięcie na stałe: konto, strony, sejf")).toBeInTheDocument();
    expect(screen.getByText("Te dane znikną 17.12")).toBeInTheDocument();
    expect(screen.queryByText(/Przypomnienie na e-mail/)).toBeNull();
  });

  it.each([
    [30, "30", "dni do usunięcia", "0%"],
    [1, "1", "dzień do usunięcia", "96.66666666666667%"],
    [0, "0", "dni do usunięcia", "100%"],
    [-3, "0", "dni do usunięcia", "100%"],
    [45, "30", "dni do usunięcia", "0%"],
  ])("licznik %i dni: %s, podpis i pasek", (dni, liczba, podpis, szerokosc) => {
    render(
      <AuthDeletionTimeline requested="a" reminder="b" deletion="c" daysLeft={dni} />,
    );
    expect(screen.getByText(liczba, { selector: "b" })).toBeInTheDocument();
    expect(screen.getByText(podpis)).toBeInTheDocument();
    expect(screen.getByTestId("deletion-bar")).toHaveStyle({ width: szerokosc });
  });
});
