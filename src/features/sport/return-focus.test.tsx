import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: vi.fn() }));

import { SportDialog } from "./sport-dialog";

// Jak „Zapisz bieg” → „Zaplanuj ten bieg”: drugie okno wchodzi w miejsce pierwszego
function Ekran() {
  const [okno, setOkno] = useState<"a" | "b" | null>(null);
  return (
    <>
      <button onClick={() => setOkno("a")}>Otwórz</button>
      <button>Inny</button>
      {okno === "a" && (
        <SportDialog title="Pierwsze" pending={false} actions={null} onClose={() => setOkno(null)}>
          <button onClick={() => setOkno("b")}>Zamień</button>
        </SportDialog>
      )}
      {okno === "b" && (
        <SportDialog title="Drugie" pending={false} actions={null} onClose={() => setOkno(null)}>
          <input aria-label="Pole" />
        </SportDialog>
      )}
    </>
  );
}

it("okno otwarte w miejsce poprzedniego trzyma fokus, a po zamknięciu oddaje go przyciskowi z ekranu", async () => {
  const user = userEvent.setup();
  render(<Ekran />);
  for (let i = 0; i < 2; i++) {
    await user.click(screen.getByRole("button", { name: "Otwórz" }));
    await user.click(screen.getByRole("button", { name: "Zamień" }));
    const drugie = await screen.findByRole("dialog", { name: "Drugie" });
    await new Promise((r) => setTimeout(r, 30));
    expect(drugie.contains(document.activeElement)).toBe(true);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Otwórz" })).toHaveFocus());
  }
});

// Jak zapis projektu, który kończy się pytaniem: przycisk wyłączony na czas zapisu zostawia fokus na stronie
function Pytanie() {
  const [okna, setOkna] = useState(0);
  return (
    <>
      <button onClick={() => setOkna(1)}>Otwórz</button>
      {okna > 0 && (
        <SportDialog title="Pod spodem" pending={false} actions={null} onClose={() => setOkna(0)}>
          <button
            onClick={(e) => {
              e.currentTarget.blur();
              setTimeout(() => setOkna(2), 10);
            }}
          >
            Zapisz
          </button>
        </SportDialog>
      )}
      {okna > 1 && (
        <SportDialog title="Pytanie" pending={false} actions={null} onClose={() => setOkna(1)}>
          <input aria-label="Pole" />
        </SportDialog>
      )}
    </>
  );
}

it("po zamknięciu okna nad oknem fokus zostaje w oknie pod spodem, a na końcu wraca na ekran", async () => {
  const user = userEvent.setup();
  render(<Pytanie />);
  await user.click(screen.getByRole("button", { name: "Otwórz" }));
  await user.click(screen.getByRole("button", { name: "Zapisz" }));
  await screen.findByRole("dialog", { name: "Pytanie" });
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Pytanie" })).toBeNull());
  await waitFor(() => expect(screen.getByRole("dialog", { name: "Pod spodem" }).contains(document.activeElement)).toBe(true));
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.getByRole("button", { name: "Otwórz" })).toHaveFocus());
});
