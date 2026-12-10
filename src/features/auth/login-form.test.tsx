import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

// Widżet Turnstile ładuje skrypt Cloudflare — w testach zastępujemy go atrapą
// resetKey wystawiamy w atrybucie, żeby sprawdzić, że zmienia się po wyniku akcji (reset tokenu)
vi.mock("@/components/auth/turnstile-widget", () => ({
  TurnstileWidget: ({ resetKey }: { resetKey?: unknown }) => (
    <input
      type="hidden"
      name="cf-turnstile-response"
      value="token"
      data-testid="turnstile"
      data-reset={JSON.stringify(resetKey)}
    />
  ),
}));

// Akcje serwerowe: logowanie zawsze zwraca błąd, Google nic nie robi
vi.mock("./actions", () => ({
  signIn: vi.fn(async () => ({
    status: "error",
    message: "Nieprawidłowy e-mail lub hasło",
  })),
  signInWithGoogle: vi.fn(async () => undefined),
}));

import { signIn, signInWithGoogle } from "./actions";
import { LoginForm } from "./login-form";

describe("LoginForm", () => {
  it("linki: reset hasła i rejestracja", () => {
    render(<LoginForm />);
    expect(
      screen.getByRole("link", { name: "Nie pamiętasz hasła?" }),
    ).toHaveAttribute("href", "/reset-hasla");
    expect(
      screen.getByRole("link", { name: "Zarejestruj się" }),
    ).toHaveAttribute("href", "/rejestracja");
  });

  it("po wysłaniu pokazuje alert z błędem logowania", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText("E-mail"), "a@b.pl");
    await user.type(screen.getByLabelText("Hasło"), "haslo12345");
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nieprawidłowy e-mail lub hasło",
    );
  });

  it("„Pokaż hasło” przełącza typ pola na text", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    const haslo = screen.getByLabelText("Hasło");
    expect(haslo).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "Pokaż hasło" }));
    expect(haslo).toHaveAttribute("type", "text");
    expect(
      screen.getByRole("button", { name: "Ukryj hasło" }),
    ).toBeInTheDocument();
  });

  it("ma jedno pole email i jedno password (różnice tylko w CSS)", () => {
    const { container } = render(<LoginForm />);
    expect(container.querySelectorAll('input[name="email"]')).toHaveLength(1);
    expect(container.querySelectorAll('input[name="password"]')).toHaveLength(
      1,
    );
  });

  it("Enter w polu hasła wysyła logowanie hasłem, a nie Google", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText("E-mail"), "a@b.pl");
    await user.type(screen.getByLabelText("Hasło"), "haslo12345{Enter}");
    expect(signIn).toHaveBeenCalled();
    expect(signInWithGoogle).not.toHaveBeenCalled();
  });

  it("po wyniku z błędem zmienia resetKey widżetu Turnstile (token jest jednorazowy)", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    const przed = screen.getByTestId("turnstile").getAttribute("data-reset");
    await user.type(screen.getByLabelText("E-mail"), "a@b.pl");
    await user.type(screen.getByLabelText("Hasło"), "haslo12345");
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }));
    await screen.findByRole("alert");
    expect(screen.getByTestId("turnstile").getAttribute("data-reset")).not.toBe(
      przed,
    );
  });

  it("nagłówek 20 px/600 i opis muted wg makiety", () => {
    render(<LoginForm />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveClass("text-xl", "font-semibold");
    expect(h1).not.toHaveClass("text-[22px]");
    const opis = screen.getByText(
      "Wróć do swojego planu tygodnia.",
    ).parentElement;
    expect(opis).toHaveClass("text-muted-foreground");
  });

  it("przycisk główny i Google 36 px jak w makiecie", () => {
    render(<LoginForm />);
    expect(screen.getByRole("button", { name: "Zaloguj się" })).toHaveClass("h-9");
    expect(
      screen.getByRole("button", { name: /Zaloguj się przez Google/ }),
    ).toHaveClass("h-9");
  });

  it("etykiety pól i link „Nie pamiętasz hasła?” bez font-mono", () => {
    const { container } = render(<LoginForm />);
    expect(container.querySelector(".font-mono")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Nie pamiętasz hasła?" }),
    ).not.toHaveClass("font-mono");
  });

  it("pusty e-mail: komunikat z makiety, aria-invalid, akcja nie wywołana", async () => {
    const user = userEvent.setup();
    vi.mocked(signIn).mockClear();
    render(<LoginForm />);
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Wpisz adres e-mail, na który założyłeś konto.",
    );
    expect(screen.getByLabelText("E-mail")).toHaveAttribute("aria-invalid", "true");
    expect(signIn).not.toHaveBeenCalled();
  });

  it("puste hasło: błąd po stronie klienta, fokus na haśle, akcja nie wywołana; edycja czyści błąd", async () => {
    const user = userEvent.setup();
    vi.mocked(signIn).mockClear();
    render(<LoginForm />);
    await user.type(screen.getByLabelText("E-mail"), "a@b.pl");
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Wpisz hasło.");
    expect(screen.getByLabelText("Hasło")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Hasło")).toHaveFocus();
    expect(signIn).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Hasło"), "x");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("zły e-mail: fokus na polu e-mail, a wpisywanie czyści błąd", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }));
    expect(screen.getByLabelText("E-mail")).toHaveFocus();
    await user.type(screen.getByLabelText("E-mail"), "a");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("E-mail")).not.toHaveAttribute("aria-invalid");
  });

  it("e-mail bez domeny: komunikat o formacie", async () => {
    const user = userEvent.setup();
    vi.mocked(signIn).mockClear();
    render(<LoginForm />);
    await user.type(screen.getByLabelText("E-mail"), "mejson@");
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "To nie wygląda na adres e-mail. Sprawdź, czy ma @ i domenę.",
    );
    expect(signIn).not.toHaveBeenCalled();
  });

  it("błąd serwera: ramka z makiety z ikoną (web)", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText("E-mail"), "a@b.pl");
    await user.type(screen.getByLabelText("Hasło"), "haslo12345");
    await user.click(screen.getByRole("button", { name: "Zaloguj się" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("bg-[#fef2f2]", "rounded-[10px]");
    expect(alert.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});
