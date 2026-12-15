import { act, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";

const { akcje, toast, uploadRowImage } = vi.hoisted(() => ({
  akcje: Object.fromEntries(
    [
      "addColumn", "addOption", "copyRows", "deleteColumn", "deletePageRows", "fetchLinkTitles", "importRows", "insertRow", "purgePageRows", "reorderFields", "restoreColumn",
      "restorePageRows", "saveColumn", "saveRowBody", "saveTableSettings", "setRowValues", "signImages", "updatePage",
    ].map((n) => [n, vi.fn()]),
  ) as Record<string, ReturnType<typeof vi.fn>>,
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  uploadRowImage: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../actions", () => akcje);
vi.mock("../row-images", async (oryginal) => ({ ...(await oryginal<typeof import("../row-images")>()), uploadRowImage }));

import type { LoadedPage } from "../load-page";
import type { RowBlock } from "../page-model";
import { filmy, zakupy } from "../test-data";
import { usePageStore } from "../use-page-store";
import { RowPanel } from "./row-panel";

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true });
  akcje.saveRowBody.mockImplementation(async (_id, _b, wersja: number) => ({ ok: true, version: wersja + 1 }));
  akcje.signImages.mockImplementation(async (paths: string[]) => ({ ok: true, urls: Object.fromEntries(paths.map((p) => [p, `https://x.test/${p}?1`])) }));
  akcje.fetchLinkTitles.mockResolvedValue({ ok: true, titles: ["Planery IKEA"] });
});

// Wiersz „Łazienka” (a2) ma pustą treść, „Kuchnia” (a1) wszystkie rodzaje bloków
const KOLEJNOSC = ["a", "a1", "a2", "a3"];
function Ekran({ dane, start }: { dane: LoadedPage; start: string }) {
  const store = usePageStore(dane);
  const [id, setId] = useState<string | null>(start);
  return (
    <>
      <button onClick={() => setId("a2")}>tabela</button>
      {id && <RowPanel store={store} rowId={id} full={false} order={KOLEJNOSC} onOpen={setId} onFull={() => {}} onClose={() => setId(null)} />}
    </>
  );
}
function otworz(start = "a2", body?: RowBlock[], dane = zakupy()) {
  if (body) dane.blocks[0].rows.find((r) => r.id === start)!.body = body;
  return { user: userEvent.setup(), ...render(<Ekran dane={dane} start={start} />) };
}
const panel = (nazwa?: string) => screen.getByRole("dialog", nazwa ? { name: `Wiersz: ${nazwa}` } : {});
const pole = (nazwa: string) => screen.getByRole("textbox", { name: nazwa });
const zapisana = () => akcje.saveRowBody.mock.calls.at(-1)! as [string, RowBlock[], number];
const zdjecie = (name = "kuchnia.png", type = "image/png", rozmiar = 10) => new File([new Uint8Array(rozmiar)], name, { type });

it("Enter dodaje blok pod spodem, zadanie po zadaniu, a puste zadanie zmienia się w tekst", async () => {
  const { user } = otworz("a2", [{ id: "x", t: "todo", v: "Kafelki" }]);
  await user.type(pole("Zadanie 1"), "{Enter}");
  expect(pole("Zadanie 2")).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(pole("Tekst 2")).toHaveFocus();
  expect(screen.queryByRole("textbox", { name: "Zadanie 2" })).not.toBeInTheDocument();
});

it("Backspace w pustym bloku usuwa go i wraca do poprzedniego, a w niepustym kasuje znak", async () => {
  const { user } = otworz("a2", [{ id: "x", t: "text", v: "Płytki" }, { id: "y", t: "text", v: "a" }]);
  await user.type(pole("Tekst 2"), "{Backspace}");
  expect(pole("Tekst 2")).toHaveValue("");
  await user.keyboard("{Backspace}");
  expect(screen.queryByRole("textbox", { name: "Tekst 2" })).not.toBeInTheDocument();
  expect(pole("Tekst 1")).toHaveFocus();
  expect(pole("Tekst 1")).toHaveValue("Płytki");
});

it("„/” w pustym tekście otwiera menu z klawiatury, Esc zamyka samo menu, a wybór zastępuje blok", async () => {
  const { user } = otworz();
  await user.click(screen.getByRole("button", { name: "Napisz coś o tym wierszu…" }));
  await user.keyboard("/");
  expect(screen.getByRole("menu", { name: "Rodzaj bloku" })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  await waitFor(() => expect(pole("Tekst 1")).toHaveFocus());
  expect(panel("Łazienka")).toBeInTheDocument();

  await user.keyboard("/");
  await user.click(screen.getByRole("menuitem", { name: "Nagłówek" }));
  await waitFor(() => expect(pole("Nagłówek 1")).toHaveFocus());
  expect(screen.queryByRole("textbox", { name: /^Tekst/ })).not.toBeInTheDocument();
  await user.keyboard("a/b");
  expect(pole("Nagłówek 1")).toHaveValue("a/b");
});

it("odhaczenie zadania zapisuje się w treści", async () => {
  const { user } = otworz("a2", [{ id: "x", t: "todo", v: "Kafelki" }]);
  await user.click(screen.getByRole("checkbox", { name: "Odhacz: Kafelki" }));
  expect(screen.getByRole("checkbox", { name: "Odznacz: Kafelki" })).toBeChecked();
  await waitFor(() => expect(zapisana()).toEqual(["a2", [{ id: "x", t: "todo", v: "Kafelki", on: true }], 0]), { timeout: 2000 });
});

it("usunięty blok wraca po „Cofnij” na swoje miejsce", async () => {
  const { user } = otworz("a2", [{ id: "x", t: "text", v: "jeden" }, { id: "y", t: "text", v: "dwa" }]);
  await user.click(screen.getByRole("button", { name: "Usuń blok 1" }));
  expect(pole("Tekst 1")).toHaveValue("dwa");
  act(() => toast.mock.calls.at(-1)![1].action.onClick());
  expect(pole("Tekst 1")).toHaveValue("jeden");
});

it("za duże zdjęcie, SVG i inny plik są odrzucone bez pustego bloku i bez wysyłania", async () => {
  otworz();
  const upusc = (plik: File) => fireEvent.drop(screen.getByRole("region", { name: "Treść" }), { dataTransfer: { files: [plik], types: ["Files"] } });
  upusc(zdjecie("duze.png", "image/png", 5 * 1024 * 1024 + 1));
  expect(toast.error).toHaveBeenLastCalledWith("Zdjęcie ma 5,1 MB, a limit to 5 MB.", expect.anything());
  upusc(zdjecie("logo.svg", "image/svg+xml"));
  expect(toast.error).toHaveBeenLastCalledWith("Zdjęcie musi być w formacie PNG, JPG, WebP albo GIF.", expect.anything());
  upusc(zdjecie("umowa.pdf", "application/pdf"));
  expect(toast.error).toHaveBeenLastCalledWith("Tu dodasz tylko zdjęcie.", expect.anything());
  expect(uploadRowImage).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Napisz coś o tym wierszu…" })).toBeInTheDocument();
});

it("wklejone zdjęcie wgrywa się dalej po zmianie wiersza i trafia do swojego bloku", async () => {
  const { user } = otworz();
  let gotowe!: (w: unknown) => void;
  uploadRowImage.mockReturnValue(new Promise((ok) => (gotowe = ok)));
  fireEvent.paste(screen.getByRole("region", { name: "Treść" }), { clipboardData: { files: [zdjecie()], types: ["Files"] } });
  expect(screen.getByText("Wgrywanie zdjęcia…")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Następny wiersz" }));
  expect(panel("Podłogi")).toBeInTheDocument();
  expect(screen.queryByText("Wgrywanie zdjęcia…")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Poprzedni wiersz" }));
  expect(screen.getByText("Wgrywanie zdjęcia…")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Zamknij panel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await act(async () => gotowe({ ok: true, path: "u1/nowe.png" }));
  await waitFor(() => expect(zapisana()[1]).toMatchObject([{ t: "img", path: "u1/nowe.png" }]), { timeout: 2000 });
  await user.click(screen.getByRole("button", { name: "tabela" }));
  expect(await screen.findByRole("textbox", { name: "Podpis zdjęcia 1" })).toBeInTheDocument();
});

it("tekst skopiowany razem z obrazem wkleja się jako tekst", () => {
  otworz("a2", [{ id: "x", t: "text", v: "" }]);
  const e = createEvent.paste(pole("Tekst 1"), { clipboardData: { files: [zdjecie()], types: ["text/plain", "Files"], getData: () => "tekst" } });
  fireEvent(pole("Tekst 1"), e);
  expect(e.defaultPrevented).toBe(false);
  expect(uploadRowImage).not.toHaveBeenCalled();
});

it("adres zdjęcia odświeża się raz po błędzie, potem zostaje komunikat", async () => {
  otworz("a1");
  const img = () => screen.findByRole("img", { name: "Szkic układu szafek" });
  fireEvent.error(await img());
  fireEvent.error(await img());
  expect(await screen.findByText("Nie udało się wczytać zdjęcia.")).toBeInTheDocument();
  expect(akcje.signImages).toHaveBeenCalledTimes(2);
});

it("link: zły adres odrzucony, dobry od razu jest kartą z domeną, a potem z nazwą strony", async () => {
  const { user } = otworz();
  let tytul!: (w: unknown) => void;
  akcje.fetchLinkTitles.mockReturnValue(new Promise((ok) => (tytul = ok)));
  await user.click(screen.getByRole("button", { name: "+ Link" }));
  await user.keyboard("javascript:alert(1){Enter}");
  expect(toast.error).toHaveBeenLastCalledWith("To nie wygląda na adres strony.", expect.anything());
  expect(akcje.fetchLinkTitles).not.toHaveBeenCalled();

  await user.clear(pole("Link 1"));
  await user.keyboard("ikea.com/pl/pl/planners{Enter}");
  const karta = screen.getByRole("link", { name: /ikea\.com/ });
  expect(karta).toHaveAttribute("href", "https://ikea.com/pl/pl/planners");
  expect(karta).toHaveAttribute("rel", expect.stringContaining("noopener"));
  await act(async () => tytul({ ok: true, titles: ["Planery IKEA"] }));
  expect(screen.getByRole("link", { name: /Planery IKEA/ })).toBeInTheDocument();
});

it("Esc zamyka panel także z tabeli i oddaje fokus, a w polu najpierw cofa wpisywanie", async () => {
  const { user } = otworz();
  await user.clear(pole("Opis"));
  await user.keyboard("coś innego{Escape}");
  expect(pole("Opis")).toHaveValue("Płytki i prysznic");
  expect(panel()).toBeInTheDocument();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(akcje.setRowValues).not.toHaveBeenCalled();

  const tabela = screen.getByRole("button", { name: "tabela" });
  await user.click(tabela);
  expect(panel("Łazienka")).toHaveFocus();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(tabela).toHaveFocus();
});

it("strzałki przechodzą między wierszami i kończą się na brzegach", async () => {
  const { user } = otworz();
  await waitFor(() => expect(panel("Łazienka")).toHaveFocus());
  await user.keyboard("{ArrowDown}{ArrowDown}");
  expect(panel("Podłogi")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Następny wiersz" })).toHaveAttribute("aria-disabled", "true");
  await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}");
  expect(panel("Remont mieszkania")).toBeInTheDocument();
});

it("zmiana wiersza, zamknięcie i wyjście ze strony od razu zapisują ostatnie znaki", async () => {
  const { user, unmount } = otworz("a2", [{ id: "x", t: "text", v: "Ba" }]);
  await user.type(pole("Tekst 1"), "t");
  await user.click(screen.getByRole("button", { name: "Następny wiersz" }));
  expect(akcje.saveRowBody).toHaveBeenLastCalledWith("a2", [{ id: "x", t: "text", v: "Bat" }], 0);

  await user.click(screen.getByRole("button", { name: "Poprzedni wiersz" }));
  await user.type(pole("Tekst 1"), "e");
  await user.click(screen.getByRole("button", { name: "Zamknij panel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await waitFor(() => expect(zapisana()).toEqual(["a2", [{ id: "x", t: "text", v: "Bate" }], 1]));

  await user.click(screen.getByRole("button", { name: "tabela" }));
  await user.type(pole("Tekst 1"), "ria");
  unmount();
  await waitFor(() => expect(zapisana()).toEqual(["a2", [{ id: "x", t: "text", v: "Bateria" }], 2]));
});

it("liczby wiersza z podwierszami są sumą bez edycji, a zła data i liczba nie zapisują się", async () => {
  const { user } = otworz("a");
  expect(screen.queryByRole("textbox", { name: "Cena" })).not.toBeInTheDocument();
  expect(screen.getByText(/^suma \d podwierszy$/)).toBeInTheDocument();
  await user.clear(pole("Zebrane"));
  await user.keyboard("dużo{Enter}");
  expect(toast.error).toHaveBeenLastCalledWith("To pole przyjmuje tylko liczby.", expect.anything());
  expect(pole("Zebrane")).toHaveValue("45");
  await user.clear(pole("Zebrane"));
  await user.keyboard("50 %{Enter}");
  await waitFor(() => expect(akcje.setRowValues).toHaveBeenCalledWith(expect.anything(), { a: { saved: 50 } }));
});

it("klik w zaznaczoną opcję ją czyści, a nowy podwiersz dochodzi do listy", async () => {
  const { user } = otworz("a");
  await user.click(within(screen.getByRole("radiogroup", { name: "Status" })).getByRole("radio", { name: "Zbieram" }));
  expect(akcje.setRowValues).toHaveBeenLastCalledWith(expect.anything(), { a: { st: null } });
  await user.type(pole("Nowy podwiersz"), "Balkon{Enter}");
  expect(pole("Nowy podwiersz")).toHaveValue("");
  expect(screen.getByRole("button", { name: /Balkon/ })).toBeInTheDocument();
});

it("usunięcie wiersza zamyka panel", async () => {
  const { user } = otworz();
  await user.click(screen.getByRole("button", { name: "Usuń wiersz" }));
  expect(akcje.deletePageRows).toHaveBeenCalledWith(["a2"]);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("Filmy i seriale nie mają podwierszy", () => {
  const dane = filmy();
  otworz(dane.blocks[0].rows[0].id, undefined, dane);
  expect(screen.queryByRole("textbox", { name: "Nowy podwiersz" })).not.toBeInTheDocument();
});

const wklej = (nazwa: string, tekst: string) => fireEvent.paste(pole(nazwa), { clipboardData: { files: [], types: ["text/plain"], getData: () => tekst } });

it("długi wklejony tekst dzieli się na bloki na granicy akapitu albo spacji i zapisuje się w całości", async () => {
  otworz("a2", [{ id: "x", t: "h", v: "Plan: " }, { id: "y", t: "text", v: "koniec" }]);
  const akapit = "słowo ".repeat(700).trim();
  wklej("Nagłówek 1", `${akapit}\r\n\r\n${akapit}\r\n${akapit}`);
  await waitFor(() => expect(pole("Tekst 3")).toHaveFocus());
  expect([pole("Nagłówek 1"), pole("Tekst 2"), pole("Tekst 3"), pole("Tekst 4")].map((p) => (p as HTMLTextAreaElement).value.length)).toEqual([akapit.length, akapit.length, akapit.length + 6, 6]);
  await waitFor(() => expect(zapisana()[1]).toHaveLength(4), { timeout: 2000 });
  expect(zapisana()[1].every((b) => b.v.length <= 5000)).toBe(true);
});

it("wklejony tekst ponad limit bloków: wchodzi to, co się mieści, i mówi o reszcie", async () => {
  otworz("a2", [...Array.from({ length: 198 }, (_, i): RowBlock => ({ id: `b${i}`, t: "text", v: "" }))]);
  wklej("Tekst 198", Array.from({ length: 5 }, () => "x".repeat(4900)).join("\n"));
  expect(toast.error.mock.calls.at(-1)![0]).toContain("200 bloków");
  await waitFor(() => expect(zapisana()[1]).toHaveLength(200), { timeout: 4000 });
});

it("pełna treść: kolejne znaki nie wchodzą i nie blokują zapisu, a skracać można", async () => {
  const { user } = otworz("a2", [{ id: "a", t: "text", v: "krótki" }, ...Array.from({ length: 57 }, (_, i): RowBlock => ({ id: `b${i}`, t: "text", v: "x".repeat(5000) }))]);
  wklej("Tekst 1", "y".repeat(6000));
  expect(toast.error.mock.calls.at(-1)![0]).toContain("290 tys. znaków");
  expect(pole("Tekst 1")).toHaveValue("krótki");
  fireEvent.change(pole("Tekst 1"), { target: { value: "z".repeat(4500) } });
  expect(pole("Tekst 1")).toHaveValue("krótki");
  await user.type(pole("Tekst 1"), "{Backspace}");
  expect(pole("Tekst 1")).toHaveValue("krótk");
});

it("pisanie w pełnym bloku mówi, że ma 5000 znaków", async () => {
  const { user } = otworz("a2", [{ id: "a", t: "text", v: "x".repeat(5000) }]);
  await user.type(pole("Tekst 1"), "y");
  expect((pole("Tekst 1") as HTMLTextAreaElement).value).toHaveLength(5000);
  expect(toast.error.mock.calls.at(-1)![0]).toContain("5000 znaków");
});

it("cofnięcie usunięcia bloku przy 200 blokach nie przekracza limitu", async () => {
  const { user } = otworz("a2", Array.from({ length: 200 }, (_, i): RowBlock => ({ id: `b${i}`, t: "text", v: "" })));
  await user.click(screen.getByRole("button", { name: "Usuń blok 1" }));
  const cofnij = toast.mock.calls.at(-1)![1].action.onClick;
  fireEvent.click(screen.getByRole("button", { name: "+ Tekst" }));
  act(() => cofnij());
  expect(screen.queryByRole("textbox", { name: "Tekst 201" })).not.toBeInTheDocument();
  expect(toast.error.mock.calls.at(-1)![0]).toContain("200 bloków");
});
