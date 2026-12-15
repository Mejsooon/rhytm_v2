import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { setRowValues, toast } = vi.hoisted(() => ({
  setRowValues: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../actions", () => ({ setRowValues }));

import type { LoadedPage } from "../load-page";
import { visibleTree, type FilterCond } from "../page-model";
import { filmy, pluginy } from "../test-data";
import { usePageStore } from "../use-page-store";
import { BoardView } from "./board-view";

beforeEach(() => {
  vi.resetAllMocks();
  setRowValues.mockResolvedValue({ ok: true });
});

const onOpen = vi.fn();
function Ekran({ dane, filters }: { dane: LoadedPage; filters: FilterCond[] }) {
  const store = usePageStore(dane);
  const tree = visibleTree(store.fields, store.rows, { query: "", filters, sort: [], expanded: new Set(), today: store.today });
  return <BoardView store={store} tree={tree} onOpen={onOpen} />;
}
const pokaz = (dane = pluginy(), filters: FilterCond[] = []) => render(<Ekran dane={dane} filters={filters} />);
const kolumna = (nazwa: string) => within(screen.getByRole("region", { name: nazwa }));
const karta = (kol: string, nazwa: string) => kolumna(kol).queryByRole("button", { name: nazwa });
const przenies = (nazwa: string, dokad: string) => screen.getByRole("button", { name: `Przenieś „${nazwa}” do: ${dokad}` });
const cofnij = () => act(async () => toast.mock.calls.at(-1)![1].action.onClick());

it("„→” przenosi kartę, zostawia na niej fokus i daje „Cofnij”", async () => {
  pokaz();
  przenies("Superpowers", "Porzucone").focus();
  await userEvent.keyboard("{Enter}");
  expect(setRowValues.mock.calls[0][1]).toEqual({ r0: { st: "st-porzucone" } });
  expect(karta("Używam", "Superpowers")).toBeNull();
  expect(karta("Porzucone", "Superpowers")).toHaveFocus();
  expect(toast.mock.calls[0][0]).toBe("Przeniesiono „Superpowers” do: Porzucone");
  await cofnij();
  expect(karta("Używam", "Superpowers")).toBeInTheDocument();
});

it("przeciągnięcie robi to samo, a upuszczenie w tej samej kolumnie nic nie zapisuje", async () => {
  pokaz();
  const dataTransfer = { setData: vi.fn(), effectAllowed: "" };
  const przeciagnij = async (do_: string) => {
    fireEvent.dragStart(karta("Używam", "Context7")!.closest("article")!, { dataTransfer });
    const cel = screen.getByRole("region", { name: do_ });
    fireEvent.dragOver(cel);
    await act(async () => void fireEvent.drop(cel));
  };
  await przeciagnij("Używam");
  expect(setRowValues).not.toHaveBeenCalled();
  await przeciagnij("Do sprawdzenia");
  expect(karta("Do sprawdzenia", "Context7")).toHaveFocus();
  await cofnij();
  expect(karta("Używam", "Context7")).toBeInTheDocument();
});

it("obcy plik upuszczony na kolumnę nic nie zmienia", () => {
  pokaz();
  fireEvent.drop(screen.getByRole("region", { name: "Porzucone" }));
  expect(setRowValues).not.toHaveBeenCalled();
});

it("nieudany zapis odsyła kartę z powrotem razem z fokusem", async () => {
  setRowValues.mockResolvedValue({ ok: false, message: "Nie udało się." });
  pokaz();
  await userEvent.click(przenies("Superpowers", "Porzucone"));
  expect(karta("Używam", "Superpowers")).toHaveFocus();
  expect(toast.error).toHaveBeenCalled();
});

it("gdy filtr chowa przeniesioną kartę, fokus dostaje kolumna", async () => {
  pokaz(pluginy(), [{ field_id: "st", op: "in", value: ["st-używam"] }]);
  await userEvent.click(przenies("Superpowers", "Porzucone"));
  expect(screen.queryByRole("button", { name: "Superpowers" })).toBeNull();
  expect(screen.getByRole("region", { name: "Porzucone" })).toHaveFocus();
});

it("„Bez statusu” jest tylko z wierszami bez statusu", async () => {
  const dane = filmy();
  const { unmount } = pokaz(dane);
  expect(screen.queryByRole("region", { name: "Bez statusu" })).toBeNull();
  unmount();
  delete dane.blocks[0].rows[0].values.st;
  pokaz(dane);
  expect(karta("Bez statusu", "The Last of Us")).toBeInTheDocument();
  await userEvent.click(przenies("The Last of Us", "Obejrzane"));
  expect(screen.queryByRole("region", { name: "Bez statusu" })).toBeNull();
});

it("klik w nazwę otwiera wiersz", async () => {
  pokaz();
  await userEvent.click(karta("Używam", "Context7")!);
  expect(onOpen).toHaveBeenCalledWith("r3");
});

it("przy wielu kolumnach „…” odsłania pozostałe przyciski", async () => {
  const dane = pluginy();
  const st = dane.blocks[0].fields.find((f) => f.id === "st")!;
  st.config.options = [...st.config.options!, ...["A", "B", "C"].map((label) => ({ id: label, label, color: "#71717a" }))];
  pokaz(dane);
  expect(screen.queryByRole("button", { name: "Przenieś „Superpowers” do: C" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Wszystkie kolumny dla „Superpowers”" }));
  await userEvent.click(przenies("Superpowers", "C"));
  expect(karta("C", "Superpowers")).toHaveFocus();
});

it("duża kolumna pokazuje część kart, ale przeniesiona karta jest widoczna zawsze", async () => {
  const dane = pluginy();
  const b = dane.blocks[0];
  const [wzor, , inny] = b.rows;
  b.rows = [...Array.from({ length: 150 }, (_, i) => ({ ...wzor, id: `w${i}`, position: i, values: { ...wzor.values, name: `Wiersz ${i}` } })), { ...inny, position: 999 }];
  pokaz(dane);
  // 200 kart na 3 kolumny
  expect(karta("Używam", "Wiersz 66")).toBeInTheDocument();
  expect(karta("Używam", "Wiersz 67")).toBeNull();
  await userEvent.click(przenies("Security Review", "Używam"));
  expect(karta("Używam", "Security Review")).toHaveFocus();
  await userEvent.click(screen.getByRole("button", { name: "Pokaż więcej: Używam" }));
  expect(karta("Używam", "Wiersz 67")).toHaveFocus();
  expect(karta("Używam", "Wiersz 149")).toBeInTheDocument();
});
