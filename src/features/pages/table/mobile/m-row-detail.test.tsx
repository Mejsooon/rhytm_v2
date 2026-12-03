import * as React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { stronaTestowa } from "../test-page";
import { MRowDetail } from "./m-row-detail";

const DZIS = "2026-11-15";

function widok(readOnly = false, ukryte: (pola: { id: string; name: string }[]) => string[] = () => []) {
  const strona = stronaTestowa("websites", "Strony WWW", [
    { Nazwa: "Fanaberia", Klient: "Fanaberia", Status: "Na żywo", Hosting: "Framer" },
  ]);
  const blok = strona.blocks.find((b) => b.type === "table")!;
  const api = {
    view: { name: "Wszystkie", filters: [], sort: [], groupBy: null, hiddenFieldIds: ukryte(blok.fields) },
    updateCell: vi.fn(async () => true),
    deleteRow: vi.fn(async () => true),
    duplicateRow: vi.fn(async () => true),
    editRow: vi.fn(),
  };
  const onClose = vi.fn();
  render(
    <MRowDetail
      open
      noun="Strona WWW"
      row={blok.rows[0]}
      fields={blok.fields}
      readOnly={readOnly}
      today={DZIS}
      onClose={onClose}
      api={api}
    />,
  );
  const pole = (nazwa: string) => blok.fields.find((f) => f.name === nazwa)!;
  return { blok, api, onClose, pole };
}

describe("MRowDetail (MNRowEdit)", () => {
  it("nagłówek z rzeczownikiem, tytuł wiersza i podpis", () => {
    widok();
    expect(screen.getByRole("dialog", { name: "Strona WWW" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zamknij" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fanaberia" })).toBeInTheDocument();
    expect(screen.getByText("Dotknij pola, żeby je zmienić. Zmiany zapisują się od razu.")).toBeInTheDocument();
  });

  it("zmiana tekstu i Enter woła updateCell raz z nową wartością", async () => {
    const user = userEvent.setup();
    const { api, blok, pole } = widok();
    await user.click(screen.getByRole("button", { name: "Klient: Fanaberia" }));
    const pole1 = screen.getByRole("textbox", { name: "Klient" });
    await user.clear(pole1);
    await user.type(pole1, "Kowalski{Enter}");
    expect(api.updateCell).toHaveBeenCalledTimes(1);
    expect(api.updateCell).toHaveBeenCalledWith(blok.rows[0], pole("Klient"), "Kowalski");
    expect(screen.queryByRole("textbox", { name: "Klient" })).not.toBeInTheDocument();
  });

  it("wybór opcji Statusu woła updateCell z id opcji i zamyka listę", async () => {
    const user = userEvent.setup();
    const { api, blok, pole } = widok();
    await user.click(screen.getByRole("button", { name: "Status: Na żywo" }));
    await user.click(screen.getByRole("button", { name: "W budowie" }));
    const opcja = pole("Status").config.options!.find((o) => o.label === "W budowie")!;
    expect(api.updateCell).toHaveBeenCalledWith(blok.rows[0], pole("Status"), opcja.id);
    expect(screen.queryByRole("button", { name: "W budowie" })).not.toBeInTheDocument();
  });

  it("„Usuń” woła deleteRow i zamyka arkusz", async () => {
    const user = userEvent.setup();
    const { api, blok, onClose } = widok();
    await user.click(screen.getByRole("button", { name: "Usuń" }));
    expect(api.deleteRow).toHaveBeenCalledWith(blok.rows[0]);
    expect(onClose).toHaveBeenCalled();
  });

  it("stuknięcie zaznaczonej opcji zostawia wartość (nie czyści)", async () => {
    const user = userEvent.setup();
    const { api, blok, pole } = widok();
    await user.click(screen.getByRole("button", { name: "Status: Na żywo" }));
    await user.click(screen.getByRole("button", { name: "Na żywo" }));
    const opcja = pole("Status").config.options!.find((o) => o.label === "Na żywo")!;
    expect(api.updateCell).toHaveBeenCalledWith(blok.rows[0], pole("Status"), opcja.id);
    expect(api.updateCell).not.toHaveBeenCalledWith(blok.rows[0], pole("Status"), null);
  });

  it("„Duplikuj” woła duplicateRow i zamyka arkusz po udanej kopii", async () => {
    const user = userEvent.setup();
    const { api, blok, onClose } = widok();
    await user.click(screen.getByRole("button", { name: "Duplikuj" }));
    expect(api.duplicateRow).toHaveBeenCalledWith(blok.rows[0]);
    expect(onClose).toHaveBeenCalled();
  });

  it("nie pokazuje pól ukrytych w aktywnym widoku, tytuł zostaje", () => {
    widok(false, (pola) => pola.filter((f) => f.name === "Klient" || f.name === "Nazwa").map((f) => f.id));
    expect(screen.queryByText("Klient")).not.toBeInTheDocument();
    expect(screen.getByText("Hosting")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fanaberia" })).toBeInTheDocument();
  });

  it("readOnly: bez edycji, podpisu i przycisków", async () => {
    widok(true);
    expect(screen.getByText("Fanaberia", { selector: "h3" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Klient: Fanaberia" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usuń" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Duplikuj" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Dotknij pola/)).not.toBeInTheDocument();
  });

  it("dwie szybkie zmiany pola zapisują ostatnią wartość", async () => {
    const user = userEvent.setup();
    const { api, blok, pole } = widok();
    await user.click(screen.getByRole("button", { name: "Klient: Fanaberia" }));
    await user.clear(screen.getByRole("textbox", { name: "Klient" }));
    await user.type(screen.getByRole("textbox", { name: "Klient" }), "A{Enter}");
    await user.click(screen.getByRole("button", { name: /^Klient:/ }));
    await user.clear(screen.getByRole("textbox", { name: "Klient" }));
    await user.type(screen.getByRole("textbox", { name: "Klient" }), "B{Enter}");
    expect(api.updateCell).toHaveBeenCalledTimes(2);
    expect(api.updateCell).toHaveBeenLastCalledWith(blok.rows[0], pole("Klient"), "B");
  });
});
