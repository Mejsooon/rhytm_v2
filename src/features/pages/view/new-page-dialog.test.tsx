import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";
import { LIMIT_EVENT } from "@/features/plan/limits";
import { NewPageDialog } from "./new-page-dialog";

const { createPage, router } = vi.hoisted(() => ({ createPage: vi.fn(), router: { push: vi.fn(), refresh: vi.fn() } }));
vi.mock("../actions", () => ({ createPage }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  vi.clearAllMocks();
  createPage.mockResolvedValue({ ok: true, id: "nowa" });
});
afterEach(() => void toast.dismiss());

function okno() {
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  const onOpenChange = vi.fn();
  render(
    <>
      <NewPageDialog open onOpenChange={onOpenChange} />
      <Toaster />
    </>,
  );
  return { user, onOpenChange };
}
type U = ReturnType<typeof userEvent.setup>;
const start = (user: U, nazwa: RegExp) => user.click(screen.getByRole("radio", { name: nazwa }));
const nazwij = (user: U, nazwa: string) => user.type(screen.getByRole("textbox", { name: "Nazwa strony" }), nazwa);
const utworz = (user: U) => user.click(screen.getByRole("button", { name: "Utwórz stronę" }));
const plik = (tekst: BlobPart, nazwa = "zakładki.csv") => new File([tekst], nazwa, { type: "text/csv" });

describe("cztery sposoby startu", () => {
  it("z szablonu: bez wpisanej nazwy strona nazywa się jak szablon, a po utworzeniu się otwiera", async () => {
    const { user, onOpenChange } = okno();
    await start(user, /Lista zakupów/);
    await utworz(user);
    expect(createPage).toHaveBeenCalledWith({ start: "tpl", title: "Lista zakupów", color: "#2f5239", template: "shop" });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/strony/nowa"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(await screen.findByText("Utworzono stronę „Lista zakupów”, jest w pasku bocznym w grupie Strony")).toBeInTheDocument();
  });

  it("pusta tabela wymaga nazwy; bez wyboru jest szara, a wybrany kolor zostaje", async () => {
    const { user } = okno();
    await start(user, /Pusta tabela/);
    await utworz(user);
    expect(screen.getByRole("alert")).toHaveTextContent("Wpisz nazwę strony.");
    expect(createPage).not.toHaveBeenCalled();
    createPage.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
    await nazwij(user, " Wyprawka ");
    await utworz(user);
    expect(createPage).toHaveBeenLastCalledWith({ start: "blank", title: "Wyprawka", color: "#71717a" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zapisać.");
    await user.click(screen.getByRole("radio", { name: "Morski" }));
    await utworz(user);
    expect(createPage).toHaveBeenLastCalledWith({ start: "blank", title: "Wyprawka", color: "#0e7490" });
  });

  it("z pliku CSV: wybór albo upuszczenie, rozpoznane kolumny, bez pustych kolumn i wierszy z arkusza", async () => {
    const { user } = okno();
    await start(user, /Import CSV/);
    await nazwij(user, "Zakładki");
    await utworz(user);
    expect(screen.getByRole("alert")).toHaveTextContent("Wybierz plik CSV.");
    fireEvent.drop(screen.getByRole("button", { name: /Przeciągnij plik CSV/ }), { dataTransfer: { files: [plik("Nazwa;Adres;;\nMDN;mdn.dev;;\n;;;\nRegex101;regex101.com;;")] } });
    expect(await screen.findByText("2 wiersze · 2 kolumny rozpoznane: tekst, link")).toBeInTheDocument();
    await utworz(user);
    expect(createPage).toHaveBeenCalledWith({
      start: "csv",
      title: "Zakładki",
      color: "#71717a",
      csv: { header: ["Nazwa", "Adres"], rows: [["MDN", "mdn.dev"], ["Regex101", "regex101.com"]] },
    });
  });

  it("z linków: zły link nie blokuje dobrych, a sto pierwszy już tak", async () => {
    const { user } = okno();
    await start(user, /Wklej linki/);
    await nazwij(user, "Linki");
    expect(screen.getByText("Nazwę każdej strony pobierzemy automatycznie.")).toBeInTheDocument();
    await utworz(user);
    expect(screen.getByRole("alert")).toHaveTextContent("Wklej co najmniej jeden poprawny link.");
    const pole = screen.getByRole("textbox", { name: "Linki" });
    fireEvent.change(pole, { target: { value: "x.pl\n".repeat(101) } });
    await utworz(user);
    expect(screen.getByRole("alert")).toHaveTextContent("Naraz wkleisz najwyżej 100 linków.");
    expect(createPage).not.toHaveBeenCalled();
    fireEvent.change(pole, { target: { value: "tryhackme.com\nto nie link\nhttps://mobbin.com" } });
    expect(screen.getByText("2 linki rozpoznane · 1 do poprawy, nazwy pobierzemy ze stron")).toBeInTheDocument();
    await utworz(user);
    expect(createPage).toHaveBeenCalledWith({ start: "paste", title: "Linki", color: "#71717a", links: ["tryhackme.com", "https://mobbin.com"] });
  });
});

it("zły plik CSV mówi, co jest nie tak, i nie zostawia poprzedniego", async () => {
  const { user } = okno();
  await start(user, /Import CSV/);
  const pole = screen.getByLabelText("Plik CSV");
  for (const [tresc, blad] of [
    ["", "Plik jest pusty."],
    [";;\n1;2;3", "Pierwszy wiersz pliku musi mieć nazwy kolumn."],
    ["Nazwa;Adres\n", "Plik nie ma wierszy z danymi."],
    [`Nazwa\n${"x\n".repeat(5001)}`, "Plik ma więcej niż 5 000 wierszy. Podziel go na mniejsze."],
    ["x".repeat(1_048_577), "Plik jest większy niż 1 MB."],
    ["PK\0\0", "To nie jest plik CSV. W arkuszu wybierz zapis jako CSV."],
  ]) {
    await user.upload(pole, plik("Nazwa\nMDN"));
    expect(await screen.findByText("zakładki.csv")).toBeInTheDocument();
    await user.upload(pole, plik(tresc, "zly.csv"));
    expect(await screen.findByRole("alert")).toHaveTextContent(blad);
    expect(screen.queryByText("zakładki.csv")).toBeNull();
  }
  // Polskie znaki ze starszego Excela (windows-1250)
  await user.upload(pole, plik(new Uint8Array([0x9c, 0x6c, 0x61, 0x64, 0x0a, 0x78])));
  expect(await screen.findByText("ślad")).toBeInTheDocument();
});

it("podwójny klik tworzy jedną stronę, a w trakcie zapisu okna nie da się zamknąć", async () => {
  let gotowe!: (w: unknown) => void;
  createPage.mockReturnValue(new Promise((ok) => (gotowe = ok)));
  const { user, onOpenChange } = okno();
  const przycisk = screen.getByRole("button", { name: "Utwórz stronę" });
  act(() => {
    przycisk.click();
    przycisk.click();
  });
  await user.keyboard("{Escape}");
  expect(createPage).toHaveBeenCalledTimes(1);
  expect(onOpenChange).not.toHaveBeenCalled();
  await act(async () => gotowe({ ok: true, id: "nowa" }));
  expect(router.push).toHaveBeenCalledTimes(1);
});

it("limit planu Free otwiera okno limitu zamiast strony", async () => {
  createPage.mockResolvedValue({ ok: false, message: "Limit", limit: "pages" });
  const limit = vi.fn();
  window.addEventListener(LIMIT_EVENT, limit);
  const { user, onOpenChange } = okno();
  await utworz(user);
  await waitFor(() => expect(limit).toHaveBeenCalledTimes(1));
  expect((limit.mock.calls[0][0] as CustomEvent).detail).toBe("pages");
  expect(onOpenChange).toHaveBeenCalledWith(false);
  expect(router.push).not.toHaveBeenCalled();
  window.removeEventListener(LIMIT_EVENT, limit);
});

it("Enter w nazwie bez linków: fokus na linkach, a komunikat zostaje i pole jest puste", async () => {
  const { user } = okno();
  await start(user, /Wklej linki/);
  await nazwij(user, "Linki{Enter}");
  const pole = screen.getByRole("textbox", { name: "Linki" });
  expect(pole).toHaveFocus();
  expect(pole).toHaveValue("");
  expect(screen.getByRole("alert")).toHaveTextContent("Wklej co najmniej jeden poprawny link.");
});
