import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ importCsvRows: vi.fn() }));
vi.mock("../actions", () => actions);

import type { PageField } from "../fields";
import type { TableRow } from "../table-model";
import { CsvImportDialog } from "./csv-import-dialog";

const field = (id: string, name: string, type: PageField["type"], config: PageField["config"] = {}): PageField => ({
  id,
  name,
  type,
  config,
  position: 0,
  isTitle: false,
});
const FIELDS = [
  field("f-tytul", "Tytuł", "text"),
  field("f-autor", "Autor", "text"),
  field("f-status", "Status", "status", { options: [{ id: "o1", label: "Czytam", color: "#0070f3" }] }),
];
const EXISTING: TableRow[] = [
  { id: "r1", values: { "f-tytul": "Diuna", "f-autor": "Frank Herbert" }, position: 0, deletedAt: null },
];

// A File with its own text() (jsdom does not always have it)
function file(content: string, name = "ksiazki.csv", size?: number) {
  const f = new File([content], name, { type: "text/csv" });
  Object.defineProperty(f, "text", { value: () => Promise.resolve(content) });
  if (size !== undefined) Object.defineProperty(f, "size", { value: size });
  return f;
}

function openDialog(over: Partial<React.ComponentProps<typeof CsvImportDialog>> = {}) {
  const onOpenChange = vi.fn();
  const onImported = vi.fn();
  render(
    <CsvImportDialog
      open
      onOpenChange={onOpenChange}
      blockId="b1"
      tableName="Książki"
      fields={FIELDS}
      rows={EXISTING}
      onImported={onImported}
      {...over}
    />,
  );
  return { onOpenChange, onImported };
}

async function chooseFile(user: ReturnType<typeof userEvent.setup>, f: File) {
  await user.upload(screen.getByLabelText("Plik CSV"), f);
}

beforeEach(() => {
  actions.importCsvRows.mockReset();
});

describe("CsvImportDialog", () => {
  it("step 1: title, description and file area as in the design", () => {
    openDialog();
    const dialog = screen.getByRole("dialog", { name: "Importuj z CSV" });
    expect(within(dialog).getByText("Dodaj wiersze do tabeli Książki z pliku CSV.")).toBeInTheDocument();
    expect(within(dialog).getByText("Przeciągnij plik CSV albo kliknij, żeby wybrać")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Dalej" })).toHaveAttribute("aria-disabled", "true");
  });

  it("choosing a file → step 2 with mapping by name and a new field for an unknown column", async () => {
    const user = userEvent.setup();
    openDialog();
    await chooseFile(user, file("Tytuł,Autor,ISBN\nDeep Work,Cal Newport,123\nSapiens,Yuval Harari,456\n"));
    const dialog = await screen.findByRole("dialog", { name: "Importuj z CSV" });
    expect(within(dialog).getByText("Sprawdź, które kolumny trafią do których pól.")).toBeInTheDocument();
    expect(within(dialog).getByText("ksiazki.csv")).toBeInTheDocument();
    expect(within(dialog).getByText("2 wiersze · 3 kolumny")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Pole dla kolumny Tytuł")).toHaveValue("field:f-tytul");
    expect(within(dialog).getByLabelText("Pole dla kolumny Autor")).toHaveValue("field:f-autor");
    expect(within(dialog).getByLabelText("Pole dla kolumny ISBN")).toHaveValue("new:text");
    expect(within(dialog).getByRole("button", { name: "Importuj 2 wiersze" })).toBeInTheDocument();
  });

  it("importing calls importCsvRows with the new field and rows, closes the dialog and reports the count", async () => {
    const user = userEvent.setup();
    actions.importCsvRows.mockResolvedValue({ ok: true, fieldIds: ["f-nowe"], count: 2 });
    const { onOpenChange, onImported } = openDialog();
    await chooseFile(user, file("Tytuł,ISBN\nDeep Work,123\nSapiens,456\n"));
    await user.selectOptions(await screen.findByLabelText("Pole dla kolumny ISBN"), "new:number");
    await user.click(screen.getByRole("button", { name: "Importuj 2 wiersze" }));
    await waitFor(() => expect(actions.importCsvRows).toHaveBeenCalledTimes(1));
    const [blockId, newFields, importedRows] = actions.importCsvRows.mock.calls[0];
    expect(blockId).toBe("b1");
    expect(newFields).toEqual([{ name: "ISBN", type: "number" }]);
    expect(importedRows).toEqual([
      { "f-tytul": "Deep Work", "new:0": 123 },
      { "f-tytul": "Sapiens", "new:0": 456 },
    ]);
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Zaimportowano 2 wiersze")).toBeInTheDocument();
    expect(screen.getByText("Gotowe.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anuluj" })).not.toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Gotowe" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("an import without new fields does not offer to create columns", async () => {
    const user = userEvent.setup();
    actions.importCsvRows.mockResolvedValue({ ok: true, fieldIds: [], count: 1 });
    openDialog({ allowNewFields: false });
    await chooseFile(user, file("Tytuł,ISBN\nDeep Work,123\n"));
    const isbn = await screen.findByLabelText("Pole dla kolumny ISBN");
    expect(isbn).toHaveValue("skip");
    expect(within(isbn).queryByRole("option", { name: /Nowe pole/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Importuj 1 wiersz" }));
    await waitFor(() => expect(actions.importCsvRows).toHaveBeenCalledWith("b1", [], [{ "f-tytul": "Deep Work" }], {}));
  });

  it("a column can be left out; the skip switch leaves out duplicates by title", async () => {
    const user = userEvent.setup();
    actions.importCsvRows.mockResolvedValue({ ok: true, fieldIds: [], count: 1 });
    const { onImported } = openDialog();
    await chooseFile(user, file("Tytuł,Autor,ISBN\nDiuna,F. Herbert,1\nDeep Work,Cal Newport,2\n"));
    await user.selectOptions(await screen.findByLabelText("Pole dla kolumny ISBN"), "skip");
    // The button counts every row of the file; skipped duplicates show only in step 3
    await user.click(screen.getByRole("button", { name: "Importuj 2 wiersze" }));
    await waitFor(() => expect(actions.importCsvRows).toHaveBeenCalled());
    const [, newFields, importedRows] = actions.importCsvRows.mock.calls[0];
    expect(newFields).toEqual([]);
    expect(importedRows).toEqual([{ "f-tytul": "Deep Work", "f-autor": "Cal Newport" }]);
    expect(await screen.findByText("Zaimportowano 1 wiersz")).toBeInTheDocument();
    expect(screen.getByText("1 pominięte jako duplikaty · 1 kolumna nie została zaimportowana („ISBN”)")).toBeInTheDocument();
    expect(onImported).toHaveBeenCalledTimes(1);
  });

  it("with duplicate skipping off every row is imported", async () => {
    const user = userEvent.setup();
    actions.importCsvRows.mockResolvedValue({ ok: true, fieldIds: [], count: 2 });
    openDialog();
    await chooseFile(user, file("Tytuł\nDiuna\nDeep Work\n"));
    await user.click(await screen.findByRole("switch", { name: "Pomiń duplikaty" }));
    await user.click(screen.getByRole("button", { name: "Importuj 2 wiersze" }));
    await waitFor(() => expect(actions.importCsvRows.mock.calls[0][2]).toHaveLength(2));
  });

  it("the duplicates switch is disabled when the title is not mapped", async () => {
    const user = userEvent.setup();
    openDialog();
    await chooseFile(user, file("Autor\nCal Newport\n"));
    expect(await screen.findByRole("switch", { name: "Pomiń duplikaty" })).toHaveAttribute("aria-disabled", "true");
  });

  it("a double click saves once; changing the file and the switch are disabled while saving", async () => {
    const user = userEvent.setup();
    let finish: (v: unknown) => void = () => {};
    actions.importCsvRows.mockReturnValue(new Promise((r) => (finish = r)));
    openDialog();
    await chooseFile(user, file("Tytuł\nDeep Work\n"));
    const button = await screen.findByRole("button", { name: "Importuj 1 wiersz" });
    await user.click(button);
    await user.click(button);
    expect(actions.importCsvRows).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Zmień plik" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Pomiń duplikaty" })).toHaveAttribute("aria-disabled", "true");
    finish({ ok: true, fieldIds: [], count: 1 });
    expect(await screen.findByText("Zaimportowano 1 wiersz")).toBeInTheDocument();
  });

  it("an exception from the action: a message in the dialog, and trying again works", async () => {
    const user = userEvent.setup();
    actions.importCsvRows.mockRejectedValueOnce(new Error("sieć")).mockResolvedValueOnce({ ok: true, fieldIds: [], count: 1 });
    openDialog();
    await chooseFile(user, file("Tytuł\nDeep Work\n"));
    await user.click(await screen.findByRole("button", { name: "Importuj 1 wiersz" }));
    expect(await screen.findByText("Nie udało się zaimportować pliku.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Importuj 1 wiersz" }));
    expect(await screen.findByText("Zaimportowano 1 wiersz")).toBeInTheDocument();
  });

  it("an unknown status label goes to newOptions", async () => {
    const user = userEvent.setup();
    actions.importCsvRows.mockResolvedValue({ ok: true, fieldIds: [], count: 1 });
    openDialog();
    await chooseFile(user, file("Tytuł,Status\nDeep Work,Przeczytana\n"));
    await user.click(await screen.findByRole("button", { name: "Importuj 1 wiersz" }));
    await waitFor(() => expect(actions.importCsvRows).toHaveBeenCalled());
    const [, , importedRows, newOptions] = actions.importCsvRows.mock.calls[0];
    expect(Object.keys(newOptions)).toEqual(["f-status"]);
    expect(importedRows[0]["f-status"]).toBe(newOptions["f-status"][0].id);
  });

  it("an import payload that is too large (over about 3.8 MB): a message and no action call", async () => {
    const user = userEvent.setup();
    openDialog();
    const long = "x".repeat(800);
    const importedRows = Array.from({ length: 5000 }, (_, i) => `Książka ${i},${long}`).join("\n");
    // The size is reported as small to get past the 1 MB limit of the file itself
    await chooseFile(user, file(`Tytuł,Autor\n${importedRows}\n`, "duzy.csv", 1000));
    await user.click(await screen.findByRole("button", { name: /^Importuj/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Plik jest za duży do zaimportowania naraz — podziel go na mniejsze części.",
    );
    expect(actions.importCsvRows).not.toHaveBeenCalled();
  });

  it("a file larger than 1 MB: a message in the dialog, and step 1 stays", async () => {
    const user = userEvent.setup();
    openDialog();
    await chooseFile(user, file("Tytuł\nA\n", "duzy.csv", 1_048_577));
    expect(await screen.findByText("Plik jest większy niż 1 MB.")).toBeInTheDocument();
    expect(screen.getByText("Przeciągnij plik CSV albo kliknij, żeby wybrać")).toBeInTheDocument();
  });

  it("a file without data rows: a message in the dialog", async () => {
    const user = userEvent.setup();
    openDialog();
    await chooseFile(user, file("Tytuł,Autor\n"));
    expect(await screen.findByText("Plik nie ma wierszy z danymi.")).toBeInTheDocument();
  });

  it("a server error: a message in the dialog, which stays open", async () => {
    const user = userEvent.setup();
    actions.importCsvRows.mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
    const { onOpenChange, onImported } = openDialog();
    await chooseFile(user, file("Tytuł\nDeep Work\n"));
    await user.click(await screen.findByRole("button", { name: "Importuj 1 wiersz" }));
    expect(await screen.findByText("Nie udało się zapisać.")).toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("changing the file returns to step 1", async () => {
    const user = userEvent.setup();
    openDialog();
    await chooseFile(user, file("Tytuł\nA\n"));
    await user.click(await screen.findByRole("button", { name: "Zmień plik" }));
    expect(screen.getByText("Przeciągnij plik CSV albo kliknij, żeby wybrać")).toBeInTheDocument();
  });
});
