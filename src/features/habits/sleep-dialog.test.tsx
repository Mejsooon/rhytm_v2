import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const akcje = vi.hoisted(() => ({ saveSleepLog: vi.fn(), deleteSleepLog: vi.fn() }));
const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("./actions", () => akcje);
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import type { SleepLog } from "./sleep";
import { SleepDialog } from "./sleep-dialog";

const PONIEDZIALEK: SleepLog = {
  date: "2026-11-16",
  sleptAt: "22:30",
  wokeAt: "06:30",
  wakeups: null,
  feeling: 5,
  tags: ["Trening"],
  note: "późny bieg",
};

function wyrenderuj(props: Partial<Parameters<typeof SleepDialog>[0]> = {}) {
  const onOpenChange = vi.fn();
  render(
    <SleepDialog open onOpenChange={onOpenChange} date="2026-11-17" logs={[PONIEDZIALEK]} goalMin={450} clock="24" today="2026-11-17" {...props} />,
  );
  return { onOpenChange, u: userEvent.setup() };
}
const cofnij = () => toast.mock.lastCall?.[1].action.onClick();

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true });
});

describe("SleepDialog", () => {
  it("Cofnij po pierwszym wpisie snu usuwa go", async () => {
    const { u, onOpenChange } = wyrenderuj();
    await u.click(screen.getByRole("button", { name: "Zapisz sen" }));
    expect(akcje.saveSleepLog).toHaveBeenCalledWith({
      date: "2026-11-17",
      sleptAt: "23:30",
      wokeAt: "07:00",
      feeling: null,
      tags: [],
      note: null,
      wakeups: 0,
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await cofnij();
    expect(akcje.deleteSleepLog).toHaveBeenCalledWith("2026-11-17");
  });

  it("zmiana nocy ładuje zapisany wpis i nie gubi notatki, a „Cofnij” oddaje poprzedni wpis", async () => {
    const { u } = wyrenderuj();
    await u.click(screen.getByRole("radio", { name: /16\.11/ }));
    expect(screen.getByLabelText("Zaśnięcie")).toHaveValue("22:30");
    expect(screen.getByLabelText(/Notatka/)).toHaveValue("późny bieg");
    expect(screen.getByRole("button", { name: "Trening wieczorem" })).toHaveAttribute("aria-pressed", "true");

    await u.click(screen.getByRole("button", { name: "Pobudka: 15 minut później" }));
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    // Pobudki nie były podane i nikt ich nie ruszył: nadal „nie podano”, nie 0
    expect(akcje.saveSleepLog).toHaveBeenCalledWith({ ...PONIEDZIALEK, wokeAt: "06:45" });
    await cofnij();
    expect(akcje.saveSleepLog).toHaveBeenLastCalledWith(PONIEDZIALEK);
    expect(akcje.deleteSleepLog).not.toHaveBeenCalled();
  });

  it("niezapisane zmiany nocy wracają po powrocie do niej, a zapis innej nocy ich nie zawiera", async () => {
    const { u } = wyrenderuj();
    await u.type(screen.getByLabelText(/Notatka/), "burza");
    await u.click(screen.getByRole("button", { name: "Stres" }));
    await u.click(screen.getByRole("radio", { name: /16\.11/ }));
    expect(screen.getByLabelText(/Notatka/)).toHaveValue("późny bieg");
    await u.click(screen.getByRole("radio", { name: /17\.11/ }));
    expect(screen.getByLabelText(/Notatka/)).toHaveValue("burza");
    expect(screen.getByRole("button", { name: "Stres" })).toHaveAttribute("aria-pressed", "true");
    await u.click(screen.getByRole("radio", { name: /16\.11/ }));
    await u.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(akcje.saveSleepLog).toHaveBeenCalledWith(PONIEDZIALEK);
  });

  it("przejście między nocami bez wpisu przenosi wpisane wartości do nowej nocy", async () => {
    const { u } = wyrenderuj();
    await u.type(screen.getByLabelText(/Notatka/), "burza");
    await u.click(screen.getByRole("radio", { name: /15\.11/ }));
    expect(screen.getByLabelText(/Notatka/)).toHaveValue("burza");
    await u.click(screen.getByRole("button", { name: "Zapisz sen" }));
    expect(akcje.saveSleepLog).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-15", note: "burza" }));
  });

  it("godzina 25:00 i równe godziny blokują zapis", async () => {
    const { u } = wyrenderuj();
    const zasniecie = screen.getByLabelText("Zaśnięcie");
    for (const zla of ["25:00", "07:00"]) {
      await u.clear(zasniecie);
      await u.type(zasniecie, zla);
      // W trakcie pisania bez ogłaszania, dopiero po próbie zapisu
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      await u.click(screen.getByRole("button", { name: "Zapisz sen" }));
      expect(screen.getByRole("alert")).toBeInTheDocument();
    }
    expect(akcje.saveSleepLog).not.toHaveBeenCalled();
  });

  it("starsza noc ma czwarty przycisk, a sen przez północ liczy się do celu z profilu", async () => {
    const { u } = wyrenderuj({ date: "2026-11-05" });
    expect(screen.getAllByRole("radio", { name: /\d+\.\d+/ })).toHaveLength(4);
    expect(screen.getByText(/osiągnięty/)).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Zaśnięcie: 15 minut później" }));
    expect(screen.getByText(/0:15 h do celu/)).toBeInTheDocument();
  });

  it("błąd zapisu zostaje w oknie", async () => {
    akcje.saveSleepLog.mockResolvedValue({ ok: false, message: "Brak połączenia" });
    const { u, onOpenChange } = wyrenderuj();
    await u.click(screen.getByRole("button", { name: "Zapisz sen" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Brak połączenia");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
});
