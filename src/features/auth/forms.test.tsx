import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { turnstile, signIn, signUp, resendConfirmation, verifySignupCode, replace } = vi.hoisted(() => ({
  turnstile: { setBusy: undefined as ((busy: boolean) => void) | undefined },
  signIn: vi.fn(),
  signUp: vi.fn(),
  resendConfirmation: vi.fn(),
  verifySignupCode: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("./actions", () => ({ signIn, signUp, resendConfirmation, verifySignupCode, signInWithGoogle: vi.fn(), signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }), usePathname: () => "/logowanie", unstable_rethrow: () => {} }));
vi.mock("@/components/auth/turnstile-widget", () => ({
  TurnstileWidget: function TurnstileWidget({ onBusyChange }: { onBusyChange?: (busy: boolean) => void }) {
    useEffect(() => {
      turnstile.setBusy = onBusyChange;
      onBusyChange?.(false);
    }, [onBusyChange]);
    return <input type="hidden" name="cf-turnstile-response" value="tok" />;
  },
}));

import { CodeStep } from "./code-step";
import { LoginForm } from "./login-form";
import { RegisterForm } from "./register-form";

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.useRealTimers());

describe("signing in", () => {
  it("without an e-mail or password does not send and puts the cursor in the invalid field", () => {
    render(<LoginForm />);
    click("Zaloguj się");
    expect(screen.getByText("Wpisz adres e-mail.")).toBeInTheDocument();
    expect(screen.getByText("Wpisz hasło.")).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toHaveFocus();
    expect(signIn).not.toHaveBeenCalled();
  });

  it("the button waits for the Turnstile verification", () => {
    render(<LoginForm />);
    const button = screen.getByRole("button", { name: "Zaloguj się" });
    expect(button).toBeEnabled();
    act(() => turnstile.setBusy?.(true));
    expect(button).toBeDisabled();
    act(() => turnstile.setBusy?.(false));
    expect(button).toBeEnabled();
  });

  it("a wrong password shows how many attempts are left; typing hides the message", async () => {
    signIn.mockResolvedValue({ status: "error", message: "Nieprawidłowy e-mail albo hasło", fieldErrors: { password: "x" }, left: 1 });
    render(<LoginForm />);
    fill("E-mail", "a@b.pl");
    fill("Hasło", "zle-haslo");
    await act(async () => click("Zaloguj się"));
    expect(await screen.findByText(/Została 1 próba\./)).toBeInTheDocument();
    fill("Hasło", "lepsze-haslo");
    expect(screen.queryByText("Nieprawidłowy e-mail albo hasło")).toBeNull();
  });

  it("the lock counts down, disables the button and ends by itself", async () => {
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

  it("success goes to the address from the server; an unchecked \"nie wylogowuj\" is not in the form", async () => {
    signIn.mockResolvedValue({ status: "success", next: "/dzis" });
    render(<LoginForm />);
    fill("E-mail", "a@b.pl");
    fill("Hasło", "haslo12345");
    fireEvent.click(screen.getByLabelText("Nie wylogowuj mnie na tym urządzeniu"));
    await act(async () => click("Zaloguj się"));
    expect((signIn.mock.calls[0][1] as FormData).get("remember")).toBeNull();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dzis"), { timeout: 2000 });
  });
});

describe("registration", () => {
  it("does not send without consent to the terms; then asks for the code, and \"Zmień adres\" returns with the typed data", async () => {
    signUp.mockResolvedValue({ status: "success", email: "ala@przyklad.pl" });
    render(<RegisterForm />);
    fill("E-mail", "ala@przyklad.pl");
    fill("Hasło", "rytm2026dobre");
    click("Utwórz konto");
    expect(screen.getByText("Zaakceptuj regulamin, żeby założyć konto.")).toBeInTheDocument();
    expect(signUp).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => click("Utwórz konto"));
    expect(await screen.findByLabelText("Kod z e-maila")).toBeInTheDocument();
    click("Zmień adres e-mail");
    expect(screen.getByLabelText("E-mail")).toHaveValue("ala@przyklad.pl");
  });
});

describe("code from the e-mail", () => {
  it("pasted with a space it gets checked, a wrong one shows an error", async () => {
    verifySignupCode.mockResolvedValue({ status: "error", message: "Ten kod się nie zgadza." });
    render(<CodeStep email="a@b.pl" password="rytm2026dobre" onBack={() => {}} />);
    click("Potwierdź e-mail");
    expect(screen.getByText("Wpisz wszystkie 6 cyfr.")).toBeInTheDocument();
    expect(verifySignupCode).not.toHaveBeenCalled();
    fill("Kod z e-maila", "482 913");
    await act(async () => click("Potwierdź e-mail"));
    expect(verifySignupCode).toHaveBeenCalledWith("a@b.pl", "482913", "rytm2026dobre");
    expect(await screen.findByText("Ten kod się nie zgadza.")).toBeInTheDocument();
  });

  it("after an hour the code expires, and a new one allows typing again", async () => {
    vi.useFakeTimers();
    resendConfirmation.mockResolvedValue({ status: "success" });
    render(<CodeStep email="a@b.pl" password="rytm2026dobre" onBack={() => {}} />);
    // A sleeping tab: the clock jumps and the countdown catches up at once
    vi.setSystemTime(Date.now() + 3_600_000);
    await act(async () => vi.advanceTimersByTime(1000));
    expect(screen.getByText("Kod wygasł")).toBeInTheDocument();
    await act(async () => click("Wyślij nowy kod"));
    expect(resendConfirmation).toHaveBeenCalledWith("a@b.pl", "tok");
    expect(screen.queryByText("Kod wygasł")).toBeNull();
    expect(screen.getByLabelText("Kod z e-maila")).toBeEnabled();
  });
});

describe("a server error leaves the checkboxes alone", () => {
  it("registration: the terms stay checked and the real reason is visible", async () => {
    signUp.mockResolvedValue({ status: "error", message: "Nie udało się założyć konta. Spróbuj ponownie." });
    render(<RegisterForm />);
    fill("E-mail", "ala@example.com");
    fill("Hasło", "rytm2026dobre");
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => click("Utwórz konto"));
    expect(await screen.findByText("Nie udało się założyć konta. Spróbuj ponownie.")).toBeInTheDocument();
    expect((signUp.mock.calls[0][1] as FormData).get("tos")).toBe("on");
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.queryByText(/Zaakceptuj regulamin/)).toBeNull();
  });

  it("signing in: unchecked \"Nie wylogowuj mnie\" stays unchecked after a wrong password", async () => {
    signIn.mockResolvedValue({ status: "error", message: "Nieprawidłowy e-mail albo hasło", fieldErrors: { password: "x" } });
    render(<LoginForm />);
    fill("E-mail", "a@b.pl");
    fill("Hasło", "zle-haslo");
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => click("Zaloguj się"));
    expect(await screen.findByText("Nieprawidłowy e-mail albo hasło")).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });
});
