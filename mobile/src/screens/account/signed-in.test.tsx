import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { refreshAccount, run } from "~/auth/session";
import { ToastProvider } from "~/components/toast";

import { SignedIn } from "./signed-in";

jest.mock("~/api/call", () => ({ ORIGIN: "https://rhytm.test", APP_HEADERS: {} }));
jest.mock("~/auth/storage", () => ({ exportFile: jest.fn(), removeExport: jest.fn() }));
jest.mock("~/auth/session", () => ({ run: jest.fn(), refreshAccount: jest.fn(), signOut: jest.fn(), finishGreeting: jest.fn(), getAccessToken: jest.fn() }));
const server = run as unknown as jest.Mock;
const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));
const show = (more: object) =>
  render(
    <ToastProvider>
      <SignedIn account={{ status: "in", userId: "u1", email: "ty@przyklad.pl", stage: "start", deletionRequestedAt: null, isOnboarded: false, greeting: null, ...more }} />
    </ToastProvider>,
  );

beforeEach(() => jest.clearAllMocks());

test("the age is required, the health consent is not", async () => {
  await show({});
  await press("Dalej");
  expect(screen.getByText("Potwierdź, że masz ukończone 16 lat.")).toBeOnTheScreen();
  expect(server).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("checkbox", { name: "Mam ukończone 16 lat" }));
  server.mockResolvedValueOnce({ ok: true, result: { ok: true } });
  await press("Dalej");
  await waitFor(() => expect(refreshAccount).toHaveBeenCalledWith("noHealth"));
  expect(server).toHaveBeenCalledWith("confirmStart", { isOldEnough: true, healthConsent: false });
});

test("an existing account learns that refusing deletes its health data", async () => {
  await show({ isOnboarded: true });
  expect(screen.getByText(/dane o zdrowiu znikną/)).toBeOnTheScreen();
});

test("a deleted account can be restored, and a failure says so", async () => {
  await show({ stage: "deleting", deletionRequestedAt: "2026-12-24T10:00:00Z" });
  server.mockResolvedValueOnce({ ok: false, code: "offline" });
  await press("Przywróć konto");
  await waitFor(() => screen.getByText(/Nie udało się zapisać/));
  expect(refreshAccount).not.toHaveBeenCalled();
  server.mockResolvedValueOnce({ ok: true, result: { ok: true } });
  await press("Przywróć konto");
  await waitFor(() => expect(refreshAccount).toHaveBeenCalledWith("restored"));
});
