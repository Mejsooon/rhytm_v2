import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { saveTrackedSports } = vi.hoisted(() => ({ saveTrackedSports: vi.fn() }));
vi.mock("./actions", () => ({ saveTrackedSports }));

import { SportCard } from "./sport-card";

const saved = { run: { on: true, goal: null }, gym: { on: true, goal: null } };
const kinds = [{ name: "Tenis", color: "#65a30d" }, { name: "Pole dance", color: "#db2777" }];

describe("SportCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveTrackedSports.mockResolvedValue({ ok: true });
  });

  it("pokazuje bieg, siłownię i rodzaje aktywności ze stanem zaznaczenia", () => {
    render(<SportCard saved={saved} kinds={kinds} />);
    expect(screen.getByRole("checkbox", { name: "Bieg" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Siłownia" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Tenis" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Zapisz" })).toBeDisabled();
  });

  it("zapisuje zaznaczony sport z celem sesji w tygodniu", async () => {
    const user = userEvent.setup();
    render(<SportCard saved={saved} kinds={kinds} />);
    await user.click(screen.getByRole("checkbox", { name: "Tenis" }));
    const cel = screen.getByRole("textbox", { name: "Cel sesji w tygodniu: Tenis" });
    await user.type(cel, "3");
    await user.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(saveTrackedSports).toHaveBeenCalledWith({
      run: { on: true, goal: null },
      gym: { on: true, goal: null },
      tenis: { on: true, goal: 3 },
    });
  });

  it("odznaczenie ostatniego sportu pokazuje błąd i blokuje zapis", async () => {
    const user = userEvent.setup();
    render(<SportCard saved={saved} kinds={kinds} />);
    await user.click(screen.getByRole("checkbox", { name: "Bieg" }));
    await user.click(screen.getByRole("checkbox", { name: "Siłownia" }));
    expect(screen.getByText("Zaznacz co najmniej jeden sport.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz" })).toBeDisabled();
  });

  it("własny sport z pola trafia na listę jako zaznaczony", async () => {
    const user = userEvent.setup();
    render(<SportCard saved={saved} kinds={kinds} />);
    await user.type(screen.getByRole("textbox", { name: "Nazwa własnego sportu" }), "Wspinaczka");
    await user.click(screen.getByRole("button", { name: "Dodaj sport" }));
    expect(screen.getByRole("checkbox", { name: "Wspinaczka" })).toBeChecked();
  });

  it("błędny cel (15) blokuje zapis", async () => {
    const user = userEvent.setup();
    render(<SportCard saved={{ ...saved, tenis: { on: true, goal: null } }} kinds={kinds} />);
    await user.type(screen.getByRole("textbox", { name: "Cel sesji w tygodniu: Tenis" }), "15");
    expect(screen.getByRole("button", { name: "Zapisz" })).toBeDisabled();
  });
});
