import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { listOwnIcons, uploadOwnIcon } = vi.hoisted(() => ({ listOwnIcons: vi.fn(), uploadOwnIcon: vi.fn() }));
vi.mock("./own-icons", async (oryginal) => ({ ...(await oryginal<object>()), listOwnIcons, uploadOwnIcon }));
// Cały zestaw (ok. 2000 przycisków) jsdom rysuje kilka sekund
vi.mock("lucide-react/dynamic", () => ({ iconNames: ["rocket", "accessibility"], DynamicIcon: () => null }));
vi.mock("./icon-actions", () => ({ signIcons: async () => ({ ok: true, urls: {} }) }));

import { IconPicker } from "./icon-picker";

const MOJA = "a1000000-0000-4000-8000-000000000001/b1000000-0000-4000-8000-000000000001.png";

beforeEach(() => {
  listOwnIcons.mockResolvedValue([]);
  uploadOwnIcon.mockReset();
});

describe("IconPicker", () => {
  it("szuka po polsku i w całym zestawie Lucide; wybór niesie ustawiony wcześniej kolor", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<IconPicker value="" onPick={onPick} />);
    const pole = screen.getByRole("textbox", { name: "Szukaj ikony" });
    expect(pole).toHaveFocus();
    await user.click(screen.getByRole("radio", { name: "Niebieski" }));
    expect(onPick).not.toHaveBeenCalled();
    await user.type(pole, "rakieta");
    await user.click(screen.getByRole("button", { name: "start" }));
    expect(onPick).toHaveBeenCalledWith("lucide:rocket#2");
    await user.clear(pole);
    await user.type(pole, "accessibility");
    await user.click(await screen.findByRole("button", { name: "accessibility" }));
    expect(onPick).toHaveBeenLastCalledWith("lucide:accessibility#2");
    await user.type(pole, "xyz");
    expect(screen.getByText(/Brak ikony dla „accessibilityxyz”/)).toBeInTheDocument();
  });

  it("zmiana koloru obecnej ikony działa od razu i prosi o zostawienie okienka; „Usuń ikonę” daje pusty zapis", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<IconPicker value="lucide:rocket#1" onPick={onPick} />);
    expect(screen.getByRole("button", { name: "start" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("radio", { name: "Czerwony" }));
    expect(onPick).toHaveBeenCalledWith("lucide:rocket#5", { keepOpen: true });
    await user.click(screen.getByRole("button", { name: "Usuń ikonę" }));
    expect(onPick).toHaveBeenLastCalledWith("");
  });

  it("otwiera się na zakładce obecnej ikony; emoji po polsku, bez polskich znaków", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<IconPicker value="emoji:🛒" onPick={onPick} />);
    expect(screen.getByRole("tab", { name: "Emoji" })).toHaveAttribute("aria-selected", "true");
    await user.type(screen.getByRole("textbox", { name: "Szukaj emoji" }), "zaglowka");
    await user.click(await screen.findByRole("button", { name: "żaglówka" }));
    expect(onPick).toHaveBeenCalledWith("emoji:⛵");
  });

  it("Własna: „Twoje ikony”, wgrany plik od razu jest wybrany, a błąd zostaje na ekranie", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    listOwnIcons.mockResolvedValue([MOJA]);
    render(<IconPicker value="" onPick={onPick} />);
    await user.click(screen.getByRole("tab", { name: "Własna" }));
    await user.click(await screen.findByRole("button", { name: "Twoja ikona 1" }));
    expect(onPick).toHaveBeenCalledWith(`own:${MOJA}`);

    uploadOwnIcon.mockResolvedValueOnce({ ok: false, message: "Plik ma ponad 1 MB. Wybierz mniejszy." });
    await user.upload(screen.getByLabelText("Plik ikony"), new File(["x"], "a.png", { type: "image/png" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Plik ma ponad 1 MB. Wybierz mniejszy.");
    uploadOwnIcon.mockResolvedValueOnce({ ok: true, path: MOJA });
    onPick.mockClear();
    await user.upload(screen.getByLabelText("Plik ikony"), new File(["x"], "a.png", { type: "image/png" }));
    expect(onPick).toHaveBeenCalledWith(`own:${MOJA}`);
  });

  it("obraz wklejony w dowolnej zakładce jest wgrywany", async () => {
    uploadOwnIcon.mockResolvedValue({ ok: true, path: MOJA });
    const onPick = vi.fn();
    render(<IconPicker value="" onPick={onPick} />);
    const plik = new File(["x"], "a.png", { type: "image/png" });
    fireEvent.paste(screen.getByRole("textbox", { name: "Szukaj ikony" }), { clipboardData: { files: [plik] } });
    await vi.waitFor(() => expect(onPick).toHaveBeenCalledWith(`own:${MOJA}`));
    expect(uploadOwnIcon).toHaveBeenCalledWith(plik);
  });
});
