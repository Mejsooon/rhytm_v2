import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { listOwnIcons, uploadOwnIcon } = vi.hoisted(() => ({ listOwnIcons: vi.fn(), uploadOwnIcon: vi.fn() }));
vi.mock("./own-icons", async (original) => ({ ...(await original<object>()), listOwnIcons, uploadOwnIcon }));
// jsdom needs a few seconds to render the whole set (about 2000 buttons)
vi.mock("lucide-react/dynamic", () => ({ iconNames: ["rocket", "accessibility"], DynamicIcon: () => null }));
vi.mock("./sign-files", () => ({ signFiles: async () => ({}) }));

import { IconPicker } from "./icon-picker";

const MINE = "a1000000-0000-4000-8000-000000000001/b1000000-0000-4000-8000-000000000001.png";

beforeEach(() => {
  localStorage.clear();
  listOwnIcons.mockResolvedValue([]);
  uploadOwnIcon.mockReset();
});

describe("IconPicker", () => {
  it("searches in Polish and in the whole Lucide set; the choice carries the color set earlier", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<IconPicker value="" onPick={onPick} />);
    const input = screen.getByRole("textbox", { name: "Szukaj ikony" });
    expect(input).toHaveFocus();
    await user.click(screen.getByRole("radio", { name: "Niebieski" }));
    expect(onPick).not.toHaveBeenCalled();
    await user.type(input, "rakieta");
    await user.click(screen.getByRole("button", { name: "start" }));
    expect(onPick).toHaveBeenCalledWith("lucide:rocket#2");
    await user.clear(input);
    await user.type(input, "accessibility");
    await user.click(await screen.findByRole("button", { name: "accessibility" }));
    expect(onPick).toHaveBeenLastCalledWith("lucide:accessibility#2");
    await user.type(input, "xyz");
    expect(screen.getByText(/Brak ikony dla „accessibilityxyz”/)).toBeInTheDocument();
  });

  it("changing the color of the current icon works at once and asks to keep the popover; removing the icon gives an empty record", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<IconPicker value="lucide:rocket#1" onPick={onPick} />);
    expect(screen.getByRole("button", { name: "start" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("radio", { name: "Czerwony" }));
    expect(onPick).toHaveBeenCalledWith("lucide:rocket#5", { keepOpen: true });
    await user.click(screen.getByRole("button", { name: "Usuń ikonę" }));
    expect(onPick).toHaveBeenLastCalledWith("");
  });

  it("opens on the tab of the current icon; emoji in Polish, without diacritics", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<IconPicker value="emoji:🛒" onPick={onPick} />);
    expect(screen.getByRole("tab", { name: "Emoji" })).toHaveAttribute("aria-selected", "true");
    await user.type(screen.getByRole("textbox", { name: "Szukaj emoji" }), "zaglowka");
    await user.click(await screen.findByRole("button", { name: "żaglówka" }));
    expect(onPick).toHaveBeenCalledWith("emoji:⛵");
  });

  it("a chosen icon and emoji wait under recent at the next opening: newest first, no repeats", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    const choose = async (tab: string, name: string) => {
      const { unmount } = render(<IconPicker value="" onPick={onPick} />);
      await user.click(screen.getByRole("tab", { name: tab }));
      await user.click((await screen.findAllByRole("button", { name }))[0]);
      unmount();
    };
    const recent = () => within(screen.getByRole("region", { name: "Ostatnie" })).getAllByRole("button").map((b) => b.getAttribute("aria-label"));
    const firstRender = render(<IconPicker value="" onPick={onPick} />);
    expect(screen.queryByRole("region", { name: "Ostatnie" })).toBeNull();
    firstRender.unmount();

    await choose("Ikony", "start");
    await choose("Ikony", "ulubione");
    await choose("Ikony", "start");
    await choose("Emoji", "laptop");
    render(<IconPicker value="" onPick={onPick} />);
    expect(recent()).toEqual(["start", "ulubione"]);
    await user.click(screen.getByRole("radio", { name: "Niebieski" }));
    await user.click(within(screen.getByRole("region", { name: "Ostatnie" })).getByRole("button", { name: "ulubione" }));
    expect(onPick).toHaveBeenLastCalledWith("lucide:star#2");
    await user.type(screen.getByRole("textbox", { name: "Szukaj ikony" }), "rakieta");
    expect(screen.queryByRole("region", { name: "Ostatnie" })).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Emoji" }));
    await screen.findByRole("region", { name: "Ostatnie" });
    expect(recent()).toEqual(["laptop"]);
  }, 20_000);

  it("a broken recent record does not break the popover", () => {
    localStorage.setItem("rhytm:ostatnie-ikony:lucide", '["<b>", 5, "star"]');
    render(<IconPicker value="" onPick={vi.fn()} />);
    expect(within(screen.getByRole("region", { name: "Ostatnie" })).getAllByRole("button")).toHaveLength(1);
  });

  it("own icons: an uploaded file is selected at once, and an error stays on screen", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    listOwnIcons.mockResolvedValue([MINE]);
    render(<IconPicker value="" onPick={onPick} />);
    await user.click(screen.getByRole("tab", { name: "Własna" }));
    await user.click(await screen.findByRole("button", { name: "Twoja ikona 1" }));
    expect(onPick).toHaveBeenCalledWith(`own:${MINE}`);

    uploadOwnIcon.mockResolvedValueOnce({ ok: false, message: "Plik ma ponad 1 MB. Wybierz mniejszy." });
    await user.upload(screen.getByLabelText("Plik ikony"), new File(["x"], "a.png", { type: "image/png" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Plik ma ponad 1 MB. Wybierz mniejszy.");
    uploadOwnIcon.mockResolvedValueOnce({ ok: true, path: MINE });
    onPick.mockClear();
    await user.upload(screen.getByLabelText("Plik ikony"), new File(["x"], "a.png", { type: "image/png" }));
    expect(onPick).toHaveBeenCalledWith(`own:${MINE}`);
  });

  it("an image pasted in any tab is uploaded", async () => {
    uploadOwnIcon.mockResolvedValue({ ok: true, path: MINE });
    const onPick = vi.fn();
    render(<IconPicker value="" onPick={onPick} />);
    const file = new File(["x"], "a.png", { type: "image/png" });
    fireEvent.paste(screen.getByRole("textbox", { name: "Szukaj ikony" }), { clipboardData: { files: [file] } });
    await vi.waitFor(() => expect(onPick).toHaveBeenCalledWith(`own:${MINE}`));
    expect(uploadOwnIcon).toHaveBeenCalledWith(file);
  });
});
