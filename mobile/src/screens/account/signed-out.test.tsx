import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { callAccount } from "~/api/call";
import { clearAttempts } from "~/auth/attempts";
import { openSession } from "~/auth/session";
import { ToastProvider } from "~/components/toast";

import { SignedOut } from "./signed-out";

jest.mock("~/api/call", () => ({ ORIGIN: "https://rhytm.test", callAccount: jest.fn() }));
jest.mock("~/auth/session", () => ({ openSession: jest.fn(async () => true) }));
const mockAsk = jest.fn(async (): Promise<string | null> => "captcha");
jest.mock("~/auth/captcha", () => ({ useCaptcha: () => ({ ask: mockAsk, cancel: jest.fn(), view: null }) }));
const server = jest.mocked(callAccount) as unknown as jest.Mock;

const answer = (result: object) => server.mockResolvedValueOnce({ ok: true, result });
const write = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));

beforeEach(async () => {
  jest.clearAllMocks();
  clearAttempts();
  await render(
    <ToastProvider>
      <SignedOut />
    </ToastProvider>,
  );
});

async function goToCode() {
  await press("Załóż konto e-mailem");
  await write("E-mail", "ty@przyklad.pl");
  await write("Hasło", "dobre-haslo-77");
  await fireEvent.press(screen.getByRole("checkbox", { name: "Akceptuję regulamin" }));
  answer({ ok: true });
  await press("Załóż konto");
  await waitFor(() => screen.getByText("Wpisz kod z e-maila"));
}

test("a wrong address is caught before anything is sent", async () => {
  await press("Zaloguj się");
  await write("E-mail", "ty@przyklad");
  await write("Hasło", "x");
  await press("Zaloguj się");
  expect(screen.getByText("To nie wygląda na adres e-mail.")).toBeOnTheScreen();
  expect(server).not.toHaveBeenCalled();
});

test("five wrong passwords lock signing in, an outage does not count", async () => {
  await press("Zaloguj się");
  await write("E-mail", "ty@przyklad.pl");
  await write("Hasło", "x");
  server.mockResolvedValueOnce({ ok: false, code: "offline" });
  await press("Zaloguj się");
  await waitFor(() => screen.getByText(/Nie udało się połączyć/));
  for (const left of ["Zostały 4 próby", "Zostały 3 próby", "Zostały 2 próby", "Została 1 próba"]) {
    answer({ ok: false, reason: "password" });
    await press("Zaloguj się");
    await waitFor(() => screen.getByText(new RegExp(left)));
  }
  answer({ ok: false, reason: "password" });
  await press("Zaloguj się");
  await waitFor(() => screen.getByText("Za dużo nieudanych prób"));
  expect(screen.queryByLabelText("Hasło")).toBeNull();
});

test("without a confirmed human nothing reaches the server", async () => {
  await press("Zaloguj się");
  await write("E-mail", "ty@przyklad.pl");
  await write("Hasło", "x");
  mockAsk.mockResolvedValueOnce(null);
  await press("Zaloguj się");
  await waitFor(() => screen.getByText(/nie jesteś botem/));
  expect(server).not.toHaveBeenCalled();
});

test("an account needs a good password and the terms", async () => {
  await press("Załóż konto e-mailem");
  await write("E-mail", "ty@przyklad.pl");
  await write("Hasło", "krotkie1");
  await fireEvent.press(screen.getByRole("checkbox", { name: "Akceptuję regulamin" }));
  expect(screen.getByRole("button", { name: "Załóż konto" })).toBeDisabled();
  await write("Hasło", "dobre-haslo-77");
  expect(screen.getByRole("button", { name: "Załóż konto" })).toBeEnabled();
  await fireEvent.press(screen.getByRole("checkbox", { name: "Akceptuję regulamin" }));
  expect(screen.getByRole("button", { name: "Załóż konto" })).toBeDisabled();
});

test("the sixth digit sends the code, a wrong one clears the field, a good one signs in", async () => {
  await goToCode();
  const code = "Kod z e-maila, 6 cyfr";
  await write(code, "12345");
  expect(server).toHaveBeenCalledTimes(1);
  answer({ ok: false, reason: "code" });
  await write(code, "123456");
  await waitFor(() => screen.getByText(/Ten kod nie pasuje/));
  expect(screen.getByLabelText(code).props.value).toBe("");
  answer({ ok: true, accessToken: "a", refreshToken: "r" });
  await write(code, "654321");
  await waitFor(() => expect(openSession).toHaveBeenCalled());
  expect(server).toHaveBeenLastCalledWith("confirmCode", { email: "ty@przyklad.pl", code: "654321", password: "dobre-haslo-77" });
});

test("a new code waits a minute", async () => {
  await goToCode();
  expect(screen.getByRole("button", { name: /Wyślij ponownie za/ })).toBeDisabled();
  const later = Date.now() + 61_000;
  const clock = jest.spyOn(Date, "now").mockReturnValue(later);
  await act(async () => new Promise((resolve) => setTimeout(resolve, 1100)));
  answer({ ok: true });
  await press("Wyślij ponownie");
  await waitFor(() => screen.getByText("Wysłaliśmy nowy kod"));
  clock.mockRestore();
});

test("leaving registration while it waits does not bring the code screen back", async () => {
  await press("Załóż konto e-mailem");
  await write("E-mail", "ty@przyklad.pl");
  await write("Hasło", "dobre-haslo-77");
  await fireEvent.press(screen.getByRole("checkbox", { name: "Akceptuję regulamin" }));
  let finish = (_: object) => {};
  server.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  // Pressing waits for the whole sign-up, so the step changes in the meantime
  const waiting = press("Załóż konto");
  await new Promise((resolve) => setTimeout(resolve, 20));
  void press("Zaloguj się");
  await new Promise((resolve) => setTimeout(resolve, 20));
  finish({ ok: true, result: { ok: true } });
  await waiting;
  await waitFor(() => screen.getByText("Wróć do swojego planu tygodnia."));
  expect(screen.queryByText("Wpisz kod z e-maila")).toBeNull();
});

test("an address the server refuses is not called a lost connection", async () => {
  await press("Zaloguj się");
  await write("E-mail", "a..b@przyklad.pl");
  await write("Hasło", "x");
  server.mockResolvedValueOnce({ ok: false, code: "arguments" });
  await press("Zaloguj się");
  await waitFor(() => screen.getByText("To nie wygląda na adres e-mail."));
});
