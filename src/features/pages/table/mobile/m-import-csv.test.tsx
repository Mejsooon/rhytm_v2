import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PageField } from "../../fields";
import { MImportCsv } from "./m-import-csv";

const pole = (id: string, name: string, type: PageField["type"], isTitle = false): PageField => ({
  id,
  name,
  type,
  config: {},
  position: 0,
  isTitle,
});
const POLA = [pole("f-tytul", "Tytuł", "text", true), pole("f-autor", "Autor", "text"), pole("f-ocena", "Ocena", "number")];

// File z własnym text() (jsdom nie zawsze je ma)
function plik(tresc: string, nazwa = "ksiazki.csv", rozmiar?: number) {
  const f = new File([tresc], nazwa, { type: "text/csv" });
  Object.defineProperty(f, "text", { value: () => Promise.resolve(tresc) });
  if (rozmiar !== undefined) Object.defineProperty(f, "size", { value: rozmiar });
  return f;
}

// 184 wiersze, z czego 3 bez tytułu
const CSV_KSIAZEK =
  "Tytuł,Autor,ISBN\r\n" +
  Array.from({ length: 184 }, (_, i) => `${i < 3 ? "" : `Książka ${i}`},Autor ${i},97800${i}`).join("\r\n") +
  "\r\n";

function ekran() {
  const api = { fields: POLA, importCsv: vi.fn(async () => true) };
  const onClose = vi.fn();
  const el = (open: boolean) => (
    <MImportCsv open={open} api={api} title="Książki" noun={["książkę", "książki", "książek"]} onClose={onClose} />
  );
  const { rerender } = render(el(true));
  return { api, onClose, zamknij: () => rerender(el(false)), otworz: () => rerender(el(true)) };
}

async function wybierz(user: ReturnType<typeof userEvent.setup>, f: File) {
  await user.upload(screen.getByLabelText("Plik CSV"), f);
}

describe("MImportCsv (MNImportCSV, MNImportCSVMap)", () => {
  it("krok 1: podpis z modułem, strefa pliku, Dalej nieaktywne bez pliku", () => {
    ekran();
    expect(screen.getByText("Krok 1 z 2")).toBeInTheDocument();
    expect(screen.getByText("Do modułu Książki. Pierwszy wiersz to nagłówki kolumn.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Wybierz z Plików/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Plik CSV")).toHaveAttribute("accept", ".csv,.tsv,text/csv,text/tab-separated-values");
    expect(screen.getByRole("button", { name: "Dalej" })).toHaveAttribute("aria-disabled", "true");
  });

  it("plik większy niż 5 MB albo pusty daje komunikat i nie ma karty pliku", async () => {
    const user = userEvent.setup();
    ekran();
    await wybierz(user, plik("a,b\n1,2\n", "duzy.csv", 5 * 1024 * 1024 + 1));
    expect(await screen.findByRole("alert")).toHaveTextContent("Plik jest większy niż 5 MB.");
    await wybierz(user, plik("", "pusty.csv"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Plik nie ma wierszy z danymi."));
    expect(screen.queryByText("pusty.csv")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dalej" })).toHaveAttribute("aria-disabled", "true");
  });

  it("karta pliku z odmianą, X usuwa plik", async () => {
    const user = userEvent.setup();
    ekran();
    await wybierz(user, plik("Tytuł,Autor\nA,B\nC,D\n", "a.csv", 2048));
    expect(await screen.findByText("a.csv")).toBeInTheDocument();
    expect(screen.getByText("2 wiersze · 2 kolumny · 2 KB")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Usuń plik" }));
    expect(screen.queryByText("a.csv")).not.toBeInTheDocument();
  });

  it("krok 2: automatyczne dopasowanie, licznik i przykład; zmiana chipu na Pomiń", async () => {
    const user = userEvent.setup();
    ekran();
    await wybierz(user, plik(CSV_KSIAZEK));
    await user.click(await screen.findByRole("button", { name: "Dalej" }));
    expect(screen.getByText("Krok 2 z 2")).toBeInTheDocument();
    expect(screen.getByText("Dopasowaliśmy 2 z 3 automatycznie.")).toBeInTheDocument();
    expect(screen.getByText("np. Książka 3")).toBeInTheDocument();
    expect(screen.getByLabelText("Pole dla kolumny Tytuł")).toHaveValue("f-tytul");
    expect(screen.getByLabelText("Pole dla kolumny ISBN")).toHaveValue("skip");
    await user.selectOptions(screen.getByLabelText("Pole dla kolumny Autor"), "skip");
    expect(screen.getByLabelText("Pole dla kolumny Autor")).toHaveValue("skip");
  });

  it("wiersze bez tytułu: żółta karta i liczba w przycisku; Importuj woła akcję z wierszami i zamyka", async () => {
    const user = userEvent.setup();
    const { api, onClose } = ekran();
    await wybierz(user, plik(CSV_KSIAZEK));
    await user.click(await screen.findByRole("button", { name: "Dalej" }));
    expect(screen.getByText("3 wiersze bez tytułu zostaną pominięte.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Importuj 181 książek" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.importCsv).toHaveBeenCalledTimes(1);
    const [nowePola, wiersze] = api.importCsv.mock.calls[0] as unknown as [unknown[], Record<string, unknown>[]];
    expect(nowePola).toEqual([]);
    expect(wiersze).toHaveLength(181);
    expect(wiersze[0]).toEqual({ "f-tytul": "Książka 3", "f-autor": "Autor 3" });
  });

  it("odmiana pominiętych: 1 wiersz zostanie pominięty", async () => {
    const user = userEvent.setup();
    ekran();
    await wybierz(user, plik("Tytuł,Autor\n,X\nA,B\n"));
    await user.click(await screen.findByRole("button", { name: "Dalej" }));
    expect(screen.getByText("1 wiersz bez tytułu zostanie pominięty.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importuj 1 książkę" })).toBeInTheDocument();
  });

  it("za duży ładunek zatrzymuje się na Dalej w kroku 1", async () => {
    const user = userEvent.setup();
    ekran();
    // ok. 4,1 MB danych: plik mieści się w 5 MB, ale ładunek przekracza limit Server Action
    const dlugi = "x".repeat(900);
    await wybierz(user, plik(`Tytuł\n${Array.from({ length: 4600 }, (_, i) => `${dlugi}${i}`).join("\n")}\n`));
    await user.click(await screen.findByRole("button", { name: "Dalej" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Plik jest za duży do zaimportowania naraz");
    expect(screen.getByText("Krok 1 z 2")).toBeInTheDocument();
  });

  it("po udanym imporcie i zamknięciu ekran nie trzyma pliku; ponowne otwarcie to krok 1", async () => {
    const user = userEvent.setup();
    const { zamknij, otworz, onClose } = ekran();
    await wybierz(user, plik(CSV_KSIAZEK));
    await user.click(await screen.findByRole("button", { name: "Dalej" }));
    await user.click(screen.getByRole("button", { name: "Importuj 181 książek" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    zamknij();
    otworz();
    expect(screen.getByText("Krok 1 z 2")).toBeInTheDocument();
    expect(screen.queryByText("ksiazki.csv")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dalej" })).toHaveAttribute("aria-disabled", "true");
  });

  it("Wstecz w kroku 2 wraca do kroku 1 z plikiem; w kroku 1 zamyka", async () => {
    const user = userEvent.setup();
    const { onClose } = ekran();
    await wybierz(user, plik(CSV_KSIAZEK));
    await user.click(await screen.findByRole("button", { name: "Dalej" }));
    await user.click(screen.getByRole("button", { name: "Wstecz" }));
    expect(screen.getByText("Krok 1 z 2")).toBeInTheDocument();
    expect(screen.getByText("ksiazki.csv")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Wstecz" }));
    expect(onClose).toHaveBeenCalled();
  });
});
