import { Activity } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendFeedback, firstStepsCount, setFirstStepsHidden, push, toastError } = vi.hoisted(() => ({
  sendFeedback: vi.fn(),
  firstStepsCount: vi.fn(),
  setFirstStepsHidden: vi.fn(),
  push: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("../actions", () => ({ sendFeedback, firstStepsCount }));
vi.mock("@/features/today/actions", () => ({ setFirstStepsHidden }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }), usePathname: () => "/ustawienia/pomoc" }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { MHelp } from "./m-help";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sendFeedback.mockResolvedValue({ ok: true });
  firstStepsCount.mockResolvedValue(1);
  setFirstStepsHidden.mockResolvedValue({ ok: true });
});

const pole = () => screen.getByRole("textbox");

describe("MHelp (CMHelp)", () => {
  it("„Co nowego” z plakietką do otwarcia, „Pierwsze kroki” prowadzą na Dziś, bez „Centrum pomocy”", async () => {
    render(<MHelp email="a@example.com" />);
    expect(screen.queryByText("Centrum pomocy")).not.toBeInTheDocument();
    expect(await screen.findByText("1 / 6 zrobione")).toBeInTheDocument();
    expect(screen.getByText("Nowe")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Co nowego/ }));
    expect(screen.getByRole("dialog", { name: "Co nowego" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Zamknij" }));
    expect(screen.queryByText("Nowe")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Pierwsze kroki/ }));
    expect(setFirstStepsHidden).toHaveBeenCalledWith(false);
    expect(push).toHaveBeenCalledWith("/dzis");
  });

  it("rodzaj zmienia etykietę; puste pole nie wysyła; jedno wysłanie i potwierdzenie", async () => {
    sendFeedback.mockImplementation(() => new Promise((ok) => setTimeout(() => ok({ ok: true }), 30)));
    render(<MHelp email="a@example.com" />);
    expect(screen.getByLabelText("Twój pomysł")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Błąd" }));
    expect(screen.getByLabelText("Co nie działa?")).toBeInTheDocument();
    const wyslij = screen.getByRole("button", { name: "Wyślij" });
    expect(wyslij).toBeDisabled();
    await userEvent.type(pole(), "Coś nie gra");
    await userEvent.dblClick(wyslij);
    expect(await screen.findByText("Dzięki, dostaliśmy to. Odpiszemy na a@example.com.")).toBeInTheDocument();
    expect(sendFeedback).toHaveBeenCalledTimes(1);
    expect(sendFeedback).toHaveBeenCalledWith(expect.objectContaining({ kind: "bug", message: "Coś nie gra", contact: true }));
  });

  it("błąd zostawia treść w polu; linki do Regulaminu i Prywatności", async () => {
    sendFeedback.mockResolvedValue({ ok: false, message: "Nie udało się wysłać. Spróbuj ponownie." });
    render(<MHelp email="a@example.com" />);
    await userEvent.type(pole(), "Pomysł");
    await userEvent.click(screen.getByRole("button", { name: "Wyślij" }));
    expect(toastError).toHaveBeenCalled();
    expect(pole()).toHaveValue("Pomysł");
    expect(screen.getByRole("link", { name: "Regulamin" })).toHaveAttribute("href", "/regulamin");
    expect(screen.getByRole("link", { name: "Prywatność" })).toHaveAttribute("href", "/prywatnosc");
  });
});

describe("MHelp po powrocie na ekran (Activity)", () => {
  it("po wysłaniu i powrocie formularz jest znów pusty", async () => {
    const ekran = (widoczny: boolean) => (
      <Activity mode={widoczny ? "visible" : "hidden"}>
        <MHelp email="a@example.com" />
      </Activity>
    );
    const { rerender } = render(ekran(true));
    await userEvent.type(pole(), "Pierwsza");
    await userEvent.click(screen.getByRole("button", { name: "Wyślij" }));
    expect(await screen.findByText(/Dzięki, dostaliśmy to/)).toBeInTheDocument();
    rerender(ekran(false));
    rerender(ekran(true));
    expect(screen.queryByText(/Dzięki, dostaliśmy to/)).not.toBeInTheDocument();
    expect(pole()).toHaveValue("");
  });
});
