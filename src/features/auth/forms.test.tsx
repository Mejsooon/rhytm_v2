import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { signIn, signUp, resendConfirmation, verifySignupCode, replace } = vi.hoisted(() => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
  resendConfirmation: vi.fn(),
  verifySignupCode: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("./actions", () => ({ signIn, signUp, resendConfirmation, verifySignupCode, signInWithGoogle: vi.fn(), signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }), usePathname: () => "/logowanie", unstable_rethrow: () => {} }));
vi.mock("@/components/auth/turnstile-widget", () => ({
  TurnstileWidget: () => <input type="hidden" name="cf-turnstile-response" value="tok" />,
}));

import { CodeStep } from "./code-step";
import { LoginForm } from "./login-form";
import { RegisterForm } from "./register-form";

const pisz = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const klik = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.useRealTimers());

describe("logowanie", () => {
  it("bez e-maila albo hasła nie wysyła i ustawia kursor w złym polu", () => {
    render(<LoginForm />);
    klik("Zaloguj się");
    expect(screen.getByText("Wpisz adres e-mail.")).toBeInTheDocument();
    expect(screen.getByText("Wpisz hasło.")).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toHaveFocus();
    expect(signIn).not.toHaveBeenCalled();
  });

  it("złe hasło pokazuje, ile prób zostało; poprawianie chowa komunikat", async () => {
    signIn.mockResolvedValue({ status: "error", message: "Nieprawidłowy e-mail albo hasło", fieldErrors: { haslo: "x" }, left: 1 });
    render(<LoginForm />);
    pisz("E-mail", "a@b.pl");
    pisz("Hasło", "zle-haslo");
    await act(async () => klik("Zaloguj się"));
    expect(await screen.findByText(/Została 1 próba\./)).toBeInTheDocument();
    pisz("Hasło", "lepsze-haslo");
    expect(screen.queryByText("Nieprawidłowy e-mail albo hasło")).toBeNull();
  });

  it("blokada odlicza, wyłącza przycisk i sama się kończy", async () => {
    vi.useFakeTimers();
    render(<LoginForm lockedFor={2} />);
    expect(screen.getByText("00:02")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zaloguj się" })).toBeDisabled();
    await act(async () => vi.advanceTimersByTime(1000));
    expect(screen.getByText("00:01")).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTime(1000));
    expect(screen.queryByText("Za dużo nieudanych prób")).toBeNull();
    expect(screen.getByRole("button", { name: "Zaloguj się" })).toBeEnabled();
  });

  it("sukces przechodzi pod adres z serwera; odznaczone „nie wylogowuj” nie idzie w formularzu", async () => {
    signIn.mockResolvedValue({ status: "success", next: "/dzis" });
    render(<LoginForm />);
    pisz("E-mail", "a@b.pl");
    pisz("Hasło", "haslo12345");
    fireEvent.click(screen.getByLabelText("Nie wylogowuj mnie na tym urządzeniu"));
    await act(async () => klik("Zaloguj się"));
    expect((signIn.mock.calls[0][1] as FormData).get("remember")).toBeNull();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dzis"), { timeout: 2000 });
  });
});

describe("rejestracja", () => {
  it("bez zgody na regulamin nie wysyła; po wysłaniu prosi o kod, a „Zmień adres” wraca z wpisanymi danymi", async () => {
    signUp.mockResolvedValue({ status: "success", email: "ala@przyklad.pl" });
    render(<RegisterForm />);
    pisz("E-mail", "ala@przyklad.pl");
    pisz("Hasło", "rytm2026dobre");
    klik("Utwórz konto");
    expect(screen.getByText("Zaakceptuj regulamin, żeby założyć konto.")).toBeInTheDocument();
    expect(signUp).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => klik("Utwórz konto"));
    expect(await screen.findByLabelText("Kod z e-maila")).toBeInTheDocument();
    klik("Zmień adres e-mail");
    expect(screen.getByLabelText("E-mail")).toHaveValue("ala@przyklad.pl");
  });
});

describe("kod z e-maila", () => {
  it("wklejony z odstępem trafia do sprawdzenia, zły pokazuje błąd", async () => {
    verifySignupCode.mockResolvedValue({ status: "error", message: "Ten kod się nie zgadza." });
    render(<CodeStep email="a@b.pl" onBack={() => {}} />);
    klik("Potwierdź e-mail");
    expect(screen.getByText("Wpisz wszystkie 6 cyfr.")).toBeInTheDocument();
    expect(verifySignupCode).not.toHaveBeenCalled();
    pisz("Kod z e-maila", "482 913");
    await act(async () => klik("Potwierdź e-mail"));
    expect(verifySignupCode).toHaveBeenCalledWith("a@b.pl", "482913");
    expect(await screen.findByText("Ten kod się nie zgadza.")).toBeInTheDocument();
  });

  it("po godzinie kod wygasa, a nowy znowu pozwala wpisywać", async () => {
    vi.useFakeTimers();
    resendConfirmation.mockResolvedValue({ status: "success" });
    render(<CodeStep email="a@b.pl" onBack={() => {}} />);
    // Uśpiona karta: zegar przeskakuje, a licznik zaraz to nadrabia
    vi.setSystemTime(Date.now() + 3_600_000);
    await act(async () => vi.advanceTimersByTime(1000));
    expect(screen.getByText("Kod wygasł")).toBeInTheDocument();
    await act(async () => klik("Wyślij nowy kod"));
    expect(resendConfirmation).toHaveBeenCalledWith("a@b.pl", "tok");
    expect(screen.queryByText("Kod wygasł")).toBeNull();
    expect(screen.getByLabelText("Kod z e-maila")).toBeEnabled();
  });
});

describe("błąd z serwera nie rusza pól wyboru", () => {
  it("rejestracja: regulamin zostaje zaznaczony i widać prawdziwy powód", async () => {
    signUp.mockResolvedValue({ status: "error", message: "Nie udało się założyć konta. Spróbuj ponownie." });
    render(<RegisterForm />);
    pisz("E-mail", "ala@example.com");
    pisz("Hasło", "rytm2026dobre");
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => klik("Utwórz konto"));
    expect(await screen.findByText("Nie udało się założyć konta. Spróbuj ponownie.")).toBeInTheDocument();
    expect((signUp.mock.calls[0][1] as FormData).get("tos")).toBe("on");
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.queryByText(/Zaakceptuj regulamin/)).toBeNull();
  });

  it("logowanie: odznaczone „Nie wylogowuj mnie” zostaje odznaczone po złym haśle", async () => {
    signIn.mockResolvedValue({ status: "error", message: "Nieprawidłowy e-mail albo hasło", fieldErrors: { haslo: "x" } });
    render(<LoginForm />);
    pisz("E-mail", "a@b.pl");
    pisz("Hasło", "zle-haslo");
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => klik("Zaloguj się"));
    expect(await screen.findByText("Nieprawidłowy e-mail albo hasło")).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });
});
