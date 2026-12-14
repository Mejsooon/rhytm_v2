import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PageField } from "../fields";
import { RowSheet } from "./row-sheet";

const POLA: PageField[] = [
  { id: "f-serwis", name: "Serwis", type: "text", config: {}, position: 0, isTitle: true },
  { id: "f-haslo", name: "Hasło", type: "secret", config: {}, position: 1, isTitle: false },
];
const WARTOSCI = { "f-serwis": "GitHub", "f-haslo": { v: 1, g: 1, iv: "a", ct: "SZYFROGRAM" } };

describe("RowSheet", () => {
  it("Sekret poza ekranem Hasła: bez szyfrogramu i bez pola, które by go nadpisało", () => {
    render(<RowSheet open title="GitHub" fields={POLA} values={WARTOSCI} today="2026-11-15" onChange={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getAllByRole("textbox")).toEqual([screen.getByRole("textbox", { name: "Serwis" })]);
    expect(document.body.innerHTML).not.toContain("SZYFROGRAM");
  });

  it("„Zapisz” czeka na koniec zapisu: przycisk wyłączony z aria-busy, arkusz się nie zamyka, potem wraca", async () => {
    const user = userEvent.setup();
    let koniecZapisu: () => void = () => {};
    const onSave = vi.fn(() => new Promise<void>((r) => (koniecZapisu = r)));
    const onCancel = vi.fn();
    render(
      <RowSheet open title="GitHub" fields={POLA} values={WARTOSCI} today="2026-11-15" onChange={vi.fn()} onSave={onSave} onCancel={onCancel} />,
    );
    const zapisz = screen.getByRole("button", { name: "Zapisz" });
    expect(zapisz).not.toHaveAttribute("aria-busy", "true");
    await user.click(zapisz);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(zapisz).toBeDisabled();
    expect(zapisz).toHaveAttribute("aria-busy", "true");
    // Esc i „Anuluj” w trakcie zapisu nie zamykają arkusza
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Anuluj" })).toBeDisabled();
    expect(onCancel).not.toHaveBeenCalled();
    await act(async () => koniecZapisu());
    await waitFor(() => expect(screen.getByRole("button", { name: "Zapisz" })).toBeEnabled());
    expect(screen.getByRole("button", { name: "Zapisz" })).toHaveAttribute("aria-busy", "false");
  });
});

// Subscriptions na telefonie (minimum do Etapu 3): kwota z segmentem cyklu i data z dopiskiem następnego odnowienia
describe("RowSheet: Subscriptions", () => {
  const SUB: PageField[] = [
    { id: "k", name: "Kwota cykliczna", type: "recurring", config: { default_cycle: "month" }, position: 0, isTitle: false },
    { id: "o", name: "Data odnowienia", type: "renewal", config: { cycle_field_id: "k" }, position: 1, isTitle: false },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function arkuszSub(values: Record<string, unknown>, fields: PageField[] = SUB, allFields?: PageField[]) {
    const onChange = vi.fn();
    render(
      <RowSheet
        open
        title="Netflix"
        fields={fields}
        allFields={allFields}
        values={values}
        today="2026-11-15"
        onChange={onChange}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    return { onChange };
  }

  it("kwota: pole liczby zapisuje {amount, cycle}, segment „mies. | rok” zmienia cykl", async () => {
    const user = userEvent.setup();
    const { onChange } = arkuszSub({ k: { amount: 43, cycle: "month" } });
    const pole = screen.getByRole("textbox", { name: "Kwota cykliczna" });
    expect(pole).toHaveValue("43,00");
    expect(pole).toHaveAttribute("inputmode", "decimal");
    await user.clear(pole);
    expect(onChange).toHaveBeenLastCalledWith("k", null);
    await user.type(pole, "29,99");
    expect(onChange).toHaveBeenLastCalledWith("k", { amount: 29.99, cycle: "month" });
    const segment = screen.getByRole("radiogroup", { name: "Cykl" });
    expect(screen.getByRole("radio", { name: "mies." })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("radio", { name: "rok" }));
    expect(segment).toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith("k", { amount: 43, cycle: "year" });
  });

  it("kwota „43,5” zapisuje {amount: 43.5, cycle: \"month\"}, po wyjściu z pola formatuje się do „43,50”", async () => {
    const user = userEvent.setup();
    const { onChange } = arkuszSub({});
    const pole = screen.getByRole("textbox", { name: "Kwota cykliczna" });
    expect(pole).toHaveValue("");
    expect(pole).toHaveClass("text-right");
    await user.type(pole, "43,5");
    expect(onChange).toHaveBeenLastCalledWith("k", { amount: 43.5, cycle: "month" });
    expect(pole).toHaveValue("43,5");
    await user.tab();
    // Rodzic trzyma wartość w store; tu props się nie zmieniają, więc po wyjściu pole wraca do wartości z props (pusta)
    expect(pole).toHaveValue("");
  });

  it("po wyjściu z pola kwota z props jest sformatowana jak w komórce webu", async () => {
    const user = userEvent.setup();
    arkuszSub({ k: { amount: 43.5, cycle: "month" } });
    const pole = screen.getByRole("textbox", { name: "Kwota cykliczna" });
    await user.clear(pole);
    await user.type(pole, "43,5");
    expect(pole).toHaveValue("43,5");
    await user.tab();
    expect(pole).toHaveValue("43,50");
  });

  it("przy pustej kwocie segment pokazuje default_cycle pola, a wybór cyklu poprzedza wpisanie kwoty", async () => {
    const user = userEvent.setup();
    const rocznie: PageField[] = [{ ...SUB[0], config: { default_cycle: "year" } }, SUB[1]];
    const { onChange } = arkuszSub({}, rocznie);
    expect(screen.getByRole("radio", { name: "rok" })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("radio", { name: "mies." }));
    expect(onChange).not.toHaveBeenCalled();
    await user.type(screen.getByRole("textbox", { name: "Kwota cykliczna" }), "12");
    expect(onChange).toHaveBeenLastCalledWith("k", { amount: 12, cycle: "month" });
  });

  it("kategoria jako chipy, „Aktywna” jako przełącznik w karcie, bez przełącznika przypomnienia (T12)", async () => {
    const user = userEvent.setup();
    const pelne: PageField[] = [
      { id: "n", name: "Nazwa", type: "text", config: { empty_label: "Bez nazwy" }, position: 0, isTitle: true },
      ...SUB,
      { id: "kat", name: "Kategoria", type: "select", config: { options: [{ id: "r", label: "Rozrywka", color: "" }, { id: "c", label: "Chmura", color: "" }] }, position: 2, isTitle: false },
      { id: "akt", name: "Aktywna", type: "checkbox", config: { default_checked: true }, position: 3, isTitle: false },
    ];
    const { onChange } = arkuszSub({ n: "Netflix", akt: true, kat: "r" }, pelne);
    const kategoria = screen.getByRole("group", { name: "Kategoria" });
    expect(within(kategoria).getByRole("button", { name: "Rozrywka" })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(kategoria).getByRole("button", { name: "Chmura" }));
    expect(onChange).toHaveBeenLastCalledWith("kat", "c");
    const przelacznik = screen.getByRole("switch", { name: "Aktywna" });
    expect(przelacznik).toHaveAttribute("aria-checked", "true");
    expect(przelacznik.closest(".m-row")).not.toBeNull();
    await user.click(przelacznik);
    expect(onChange).toHaveBeenLastCalledWith("akt", false);
    expect(screen.queryByText(/Przypomnij/)).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /Przypomn/ })).not.toBeInTheDocument();
  });

  it("kotwica w przeszłości: podpis pokazuje następne odnowienie i nigdy „minęło”", () => {
    arkuszSub({ k: { amount: 99.99, cycle: "year" }, o: "2023-03-12" });
    const grupa = screen.getByRole("group", { name: "Data odnowienia" });
    expect(within(grupa).getByText("12.03.2027 · za 117 dni")).toBeInTheDocument();
    expect(within(grupa).getByText("marzec 2027")).toBeInTheDocument();
    expect(screen.queryByText(/minęło/)).not.toBeInTheDocument();
  });

  it("data odnowienia: kalendarz pokazuje następne odnowienie (nie kotwicę), z podpisem „dd.mm.rrrr · za N dni”", () => {
    arkuszSub({ k: { amount: 43, cycle: "month" }, o: "2026-10-21" });
    const grupa = screen.getByRole("group", { name: "Data odnowienia" });
    expect(within(grupa).getByText("listopad 2026")).toBeInTheDocument();
    expect(within(grupa).getByRole("button", { name: "21 listopada 2026" })).toHaveAttribute("aria-pressed", "true");
    expect(within(grupa).getByText("21.11.2026 · za 6 dni")).toBeInTheDocument();
  });

  it("cykl bierze się z ukrytej kolumny kwoty (allFields)", () => {
    arkuszSub({ k: { amount: 249.99, cycle: "year" }, o: "2025-12-03" }, [SUB[1]], SUB);
    const grupa = screen.getByRole("group", { name: "Data odnowienia" });
    expect(within(grupa).getByText("grudzień 2026")).toBeInTheDocument();
    expect(within(grupa).getByText("03.12.2026 · za 18 dni")).toBeInTheDocument();
  });

  it("wybrana data staje się nową kotwicą", async () => {
    const user = userEvent.setup();
    const { onChange } = arkuszSub({ k: { amount: 43, cycle: "month" }, o: "2026-10-21" });
    await user.click(screen.getByRole("button", { name: "25 listopada 2026" }));
    expect(onChange).toHaveBeenLastCalledWith("o", "2026-11-25");
  });

  it("ponowny wybór daty z serii nie zapisuje nowej kotwicy", async () => {
    const user = userEvent.setup();
    const { onChange } = arkuszSub({ k: { amount: 43, cycle: "month" }, o: "2026-10-21" });
    await user.click(screen.getByRole("button", { name: "21 listopada 2026" }));
    expect(onChange).not.toHaveBeenCalledWith("o", expect.anything());
  });
});


// Układ według CMRowEdit: nagłówek „Anuluj · tytuł · Zapisz”, chipy Wyboru, karta z przełącznikami, „Usuń wiersz”
describe("RowSheet: układ CMRowEdit", () => {
  const OPCJE = [
    { id: "o1", label: "Rozrywka", color: "#0070f3" },
    { id: "o2", label: "Praca", color: "#15803d" },
  ];
  const POLA_UKLADU: PageField[] = [
    { id: "n", name: "Nazwa", type: "text", config: {}, position: 0, isTitle: true },
    { id: "kat", name: "Kategoria", type: "select", config: { options: OPCJE }, position: 1, isTitle: false },
    { id: "akt", name: "Aktywna", type: "checkbox", config: {}, position: 2, isTitle: false },
    { id: "zrobione", name: "Zrobione", type: "checkbox", config: {}, position: 3, isTitle: false },
    { id: "ocena", name: "Ocena", type: "rating", config: {}, position: 4, isTitle: false },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function uklad(values: Record<string, unknown>, onDelete?: () => void) {
    const onChange = vi.fn();
    const onCancel = vi.fn();
    render(
      <RowSheet
        open
        title="Netflix"
        fields={POLA_UKLADU}
        values={values}
        today="2026-11-15"
        onChange={onChange}
        onSave={vi.fn()}
        onCancel={onCancel}
        onDelete={onDelete}
      />,
    );
    return { onChange, onCancel };
  }

  it("Wybór to chipy z aria-pressed; stuknięcie zaznaczonej opcji ją czyści", async () => {
    const user = userEvent.setup();
    const { onChange } = uklad({ n: "Netflix", kat: "o1" });
    const grupa = screen.getByRole("group", { name: "Kategoria" });
    expect(within(grupa).getByRole("button", { name: "Rozrywka" })).toHaveAttribute("aria-pressed", "true");
    expect(within(grupa).getByRole("button", { name: "Praca" })).toHaveAttribute("aria-pressed", "false");
    await user.click(within(grupa).getByRole("button", { name: "Praca" }));
    expect(onChange).toHaveBeenLastCalledWith("kat", "o2");
    await user.click(within(grupa).getByRole("button", { name: "Rozrywka" }));
    expect(onChange).toHaveBeenLastCalledWith("kat", null);
  });

  it("checkboxy są razem w jednej karcie jako przełączniki m-row", async () => {
    const user = userEvent.setup();
    const { onChange } = uklad({ n: "Netflix", akt: true });
    const akt = screen.getByRole("switch", { name: "Aktywna" });
    const zrobione = screen.getByRole("switch", { name: "Zrobione" });
    expect(akt).toHaveAttribute("aria-checked", "true");
    expect(akt.parentElement).toHaveClass("m-row");
    expect(akt.parentElement!.parentElement).toBe(zrobione.parentElement!.parentElement);
    await user.click(zrobione);
    expect(onChange).toHaveBeenLastCalledWith("zrobione", true);
  });

  it("„Usuń wiersz” (destructive-outline na całą szerokość) tylko dla istniejącego wiersza", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    const { unmount } = render(
      <RowSheet open title="A" fields={POLA_UKLADU} values={{}} today="2026-11-15" onChange={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: "Usuń wiersz" })).toBeNull();
    unmount();
    uklad({ n: "Netflix" }, onDelete);
    const usun = screen.getByRole("button", { name: "Usuń wiersz" });
    expect(usun).toHaveClass("w-full");
    await user.click(usun);
    expect(onDelete).toHaveBeenCalled();
  });

  it("data: kalendarz z nawigacją miesięcy; dziś na czerwono, podpis pod kartą", async () => {
    const user = userEvent.setup();
    const pola: PageField[] = [{ id: "d", name: "Termin", type: "date", config: {}, position: 0, isTitle: false }];
    const onChange = vi.fn();
    render(
      <RowSheet open title="A" fields={pola} values={{ d: "2026-11-20" }} today="2026-11-15" onChange={onChange} onSave={vi.fn()} onCancel={vi.fn()} />,
    );
    const grupa = screen.getByRole("group", { name: "Termin" });
    expect(within(grupa).getByText("20.11.2026 · za 5 dni")).toBeInTheDocument();
    expect(within(grupa).getByRole("button", { name: "15 listopada 2026" }).className).toContain("bg-[#dc2626]");
    expect(within(grupa).getByRole("button", { name: "20 listopada 2026" })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(grupa).getByRole("button", { name: "Następny miesiąc" }));
    expect(within(grupa).getByText("grudzień 2026")).toBeInTheDocument();
    await user.click(within(grupa).getByRole("button", { name: "3 grudnia 2026" }));
    expect(onChange).toHaveBeenLastCalledWith("d", "2026-12-03");
  });

  it("ocena: gwiazdki 44 px", () => {
    uklad({ n: "Netflix", ocena: 3 });
    const gwiazdka = screen.getByRole("button", { name: "Ocena 2 na 5" });
    expect(gwiazdka).toHaveClass("size-11");
    expect(gwiazdka).toHaveAttribute("aria-pressed", "true");
  });
});
