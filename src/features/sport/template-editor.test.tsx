import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { push, saveTemplate, deleteTemplate } = vi.hoisted(() => ({
  push: vi.fn(),
  saveTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("./actions", () => ({ saveTemplate, deleteTemplate }));

import { daneSportu, SZABLON_PUSH } from "./sport-test-data";
import { TemplateEditor, type TemplateEditorData } from "./template-editor";

const WYC = "Wyciskanie na ławce";
const POMPKI = "Pompki na poręczach";

function dane(nowy = false): TemplateEditorData {
  const s = daneSportu();
  return {
    profile: s.profile,
    exercises: s.exercises,
    template: nowy ? null : s.templates[0],
  };
}

const zapisz = () =>
  screen.getAllByRole("button", { name: "Zapisz szablon" })[0];
// Nazwy ćwiczeń w kolejności wierszy tabeli
const kolejnosc = () =>
  screen.getAllByTestId("wiersz-cwiczenia").map((w) => w.dataset.name);

beforeEach(() => {
  vi.clearAllMocks();
  saveTemplate.mockResolvedValue({ ok: true, id: SZABLON_PUSH });
  deleteTemplate.mockResolvedValue({ ok: true });
});

describe("TemplateEditor — nowy szablon", () => {
  it("okruszki są nawigacją „Okruszki”", () => {
    render(<TemplateEditor data={dane(true)} />);
    const nav = screen.getByRole("navigation", { name: "Okruszki" });
    expect(nav).toHaveTextContent("Sport");
  });

  it("ścieżka „Nowy szablon”, nagłówek, brak ćwiczeń i brak „Usuń szablon”", () => {
    render(<TemplateEditor data={dane(true)} />);
    // „Anuluj” w nagłówku i pod formularzem bez ramki (ghost), na telefonie 44 px
    for (const anuluj of screen.getAllByRole("link", { name: "Anuluj" })) {
      expect(anuluj).toHaveClass(
        "border-transparent",
        "bg-transparent",
        "h-8",
        "max-[799px]:h-11",
      );
    }
    expect(
      screen.getByText("Nowy szablon", { selector: "span" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Szablony treningów" }),
    ).toHaveAttribute("href", "/sport/szablony");
    // Dwa nagłówki: h1 web w treści i tytuł .m-head telefonu (CSS pokazuje jeden)
    expect(
      screen.getAllByRole("heading", { name: "Nowy szablon" }),
    ).toHaveLength(2);
    expect(screen.getByText("0 ćwiczeń · 0 serii")).toBeInTheDocument();
    expect(
      screen.getByText("Brak ćwiczeń — dodaj pierwsze poniżej."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Usuń szablon" }),
    ).not.toBeInTheDocument();
  });

  it("„Zapisz szablon” nieaktywny bez nazwy lub ćwiczeń; klik pokazuje „Podaj nazwę.”", async () => {
    render(<TemplateEditor data={dane(true)} />);
    expect(zapisz()).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(zapisz());
    expect(screen.getByText("Podaj nazwę.")).toBeInTheDocument();
    expect(saveTemplate).not.toHaveBeenCalled();

    // Sama nazwa nie wystarczy
    await userEvent.type(screen.getByLabelText("Nazwa szablonu"), "Push");
    expect(zapisz()).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByText("Podaj nazwę.")).not.toBeInTheDocument();
  });

  it("nowe ćwiczenie z dymka: 3 serie, „8–10”, „2:00”", async () => {
    render(<TemplateEditor data={dane(true)} />);
    await userEvent.click(screen.getByRole("button", { name: "+ Ćwiczenie" }));
    await userEvent.click(
      await screen.findByRole("button", { name: /^Hip thrust/ }),
    );
    expect(kolejnosc()).toEqual(["Hip thrust"]);
    expect(screen.getByTestId("serie-Hip thrust")).toHaveTextContent("3");
    expect(screen.getByLabelText("Hip thrust: powtórzenia")).toHaveValue(
      "8–10",
    );
    expect(screen.getByLabelText("Hip thrust: przerwa")).toHaveValue("2:00");
    // Pola powtórzeń i przerwy mają ≥ 44 px na telefonie
    expect(screen.getByLabelText("Hip thrust: powtórzenia")).toHaveClass(
      "max-[799px]:h-11",
    );
    expect(screen.getByLabelText("Hip thrust: przerwa")).toHaveClass(
      "max-[799px]:h-11",
    );
    expect(screen.getByText("1 ćwiczenie · 3 serie")).toBeInTheDocument();
  });

  it("godzina startu widoczna tylko przy wybranych dniach (domyślnie 17:00)", async () => {
    render(<TemplateEditor data={dane(true)} />);
    expect(
      screen.queryByRole("button", { name: "Godzina startu" }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Wt" }));
    expect(screen.getByRole("button", { name: "Wt" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Zaznaczony dzień to biała pigułka w szarym torze (.seg z makiety)
    expect(screen.getByRole("button", { name: "Wt" })).toHaveClass(
      "bg-white",
      "text-foreground",
      "w-9",
    );
    expect(screen.getByRole("button", { name: "Pn" })).toHaveClass(
      "max-[799px]:h-11",
      "bg-transparent",
      "text-muted-foreground",
    );
    expect(screen.getByRole("group", { name: "Dni tygodnia" })).toHaveClass(
      "bg-muted",
    );
    expect(
      screen.getByRole("button", { name: "Godzina startu" }),
    ).toHaveTextContent("17:00");
    await userEvent.click(screen.getByRole("button", { name: "Wt" }));
    expect(
      screen.queryByRole("button", { name: "Godzina startu" }),
    ).not.toBeInTheDocument();
  });

  it("zapis nowego: dane szablonu i powrót do listy z komunikatem „Dodano”", async () => {
    render(<TemplateEditor data={dane(true)} />);
    await userEvent.type(screen.getByLabelText("Nazwa szablonu"), " Nogi ");
    await userEvent.click(screen.getByRole("button", { name: "Nd" }));
    await userEvent.click(screen.getByRole("button", { name: "Pn" }));
    await userEvent.click(screen.getByRole("button", { name: "+ Ćwiczenie" }));
    await userEvent.click(
      await screen.findByRole("button", { name: /^Hip thrust/ }),
    );
    const przerwa = screen.getByLabelText("Hip thrust: przerwa");
    await userEvent.clear(przerwa);
    await userEvent.type(przerwa, "1:30");
    expect(zapisz()).toHaveAttribute("aria-disabled", "false");
    await userEvent.click(zapisz());

    expect(saveTemplate).toHaveBeenCalledWith({
      name: "Nogi",
      weekdays: [1, 7],
      startTime: "17:00",
      items: [
        {
          exerciseName: "Hip thrust",
          setsCount: 3,
          repsText: "8–10",
          restS: 90,
        },
      ],
    });
    expect(push).toHaveBeenCalledWith(
      `/sport/szablony?komunikat=dodano&nazwa=${encodeURIComponent("Nogi")}`,
    );
  });
});

describe("TemplateEditor — wygląd COSS", () => {
  it("pole nazwy jak .inp, przycisk „+ Ćwiczenie” md, tabela w karcie", () => {
    render(<TemplateEditor data={dane()} />);
    expect(screen.getByLabelText("Nazwa szablonu")).toHaveClass(
      "h-8",
      "shadow-xs",
      "rounded-md",
    );
    const dodaj = screen.getByRole("button", { name: "+ Ćwiczenie" });
    expect(dodaj).toHaveClass("h-8", "bg-white");
    // Ikona plus i tekst „Ćwiczenie” jak w makiecie (domyślny trigger ExercisePicker)
    expect(dodaj.querySelector("svg")).not.toBeNull();
    expect(dodaj).toHaveTextContent("Ćwiczenie");
    const wiersz = screen.getAllByTestId("wiersz-cwiczenia")[0];
    // Numer w szarej odznace, długa nazwa ćwiczenia ucinana
    expect(within(wiersz).getByText("1")).toHaveClass("bg-subtle");
    expect(within(wiersz).getByText(WYC)).toHaveClass("truncate", "min-w-0");
    // Pola powtórzeń i przerwy 30 px
    expect(screen.getByLabelText(`${WYC}: powtórzenia`)).toHaveClass(
      "h-[30px]",
      "shadow-xs",
    );
  });

  it("serie w jednej ramce, ikony 28 px, ✕ na czerwono, „Usuń szablon” jak .btndo", () => {
    render(<TemplateEditor data={dane()} />);
    const mniej = screen.getByRole("button", { name: `${WYC}: mniej serii` });
    expect(mniej).toHaveClass("w-7", "rounded-none");
    expect(mniej.closest("[data-testid=stepper-serii]")).toHaveClass(
      "max-[799px]:h-11",
      "rounded-md",
      "border",
      "border-field-border",
      "overflow-hidden",
    );
    expect(screen.getByRole("button", { name: `Usuń ${WYC}` })).toHaveClass(
      "text-destructive-foreground",
      "w-7",
    );
    expect(
      screen.getByRole("button", { name: `Przesuń ${WYC} w górę` }),
    ).toHaveClass("aria-disabled:opacity-35");
    expect(screen.getByRole("button", { name: "Usuń szablon" })).toHaveClass(
      "bg-white",
      "border-input",
      "text-destructive-foreground",
      "h-8",
    );
  });

  it("stopka z przyciskami jest w karcie (.foot)", () => {
    render(<TemplateEditor data={dane()} />);
    const stopka = screen
      .getAllByRole("button", { name: "Zapisz szablon" })[1]
      .closest("[data-testid=stopka-szablonu]");
    expect(stopka).toHaveClass("border-t", "bg-black/[.025]");
  });
});

describe("TemplateEditor — istniejący szablon", () => {
  it("ścieżka „Edycja: X” na żywo, wypełnione pola, przerwa jako m:ss", async () => {
    render(<TemplateEditor data={dane()} />);
    expect(screen.getByText("Edycja: Push")).toBeInTheDocument();
    expect(
      screen.getAllByRole("heading", { name: "Edytuj szablon" }),
    ).toHaveLength(2);
    expect(screen.getByLabelText("Nazwa szablonu")).toHaveValue("Push");
    expect(screen.getByRole("button", { name: "Cz" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.getByRole("button", { name: "Godzina startu" }),
    ).toHaveTextContent("15:00");
    expect(kolejnosc()).toEqual([WYC, POMPKI]);
    expect(screen.getByLabelText(`${WYC}: przerwa`)).toHaveValue("2:00");
    expect(screen.getByLabelText(`${POMPKI}: przerwa`)).toHaveValue("1:30");
    expect(screen.getByText("2 ćwiczenia · 7 serii")).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText("Nazwa szablonu"));
    expect(screen.getByText("Edycja: bez nazwy")).toBeInTheDocument();
  });

  it("serie −/+ w zakresie 1–10", async () => {
    render(<TemplateEditor data={dane()} />);
    const serie = screen.getByTestId(`serie-${WYC}`);
    expect(serie).toHaveTextContent("4");
    const wiecej = screen.getByRole("button", { name: `${WYC}: więcej serii` });
    for (let i = 0; i < 8; i++) await userEvent.click(wiecej);
    expect(serie).toHaveTextContent("10");
    const mniej = screen.getByRole("button", { name: `${WYC}: mniej serii` });
    for (let i = 0; i < 12; i++) await userEvent.click(mniej);
    expect(serie).toHaveTextContent("1");
  });

  it("↑ ↓ ✕ zmieniają kolejność i usuwają; skrajne strzałki nieaktywne", async () => {
    render(<TemplateEditor data={dane()} />);
    expect(
      screen.getByRole("button", { name: `Przesuń ${WYC} w górę` }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByRole("button", { name: `Przesuń ${POMPKI} w dół` }),
    ).toHaveAttribute("aria-disabled", "true");

    await userEvent.click(
      screen.getByRole("button", { name: `Przesuń ${WYC} w dół` }),
    );
    expect(kolejnosc()).toEqual([POMPKI, WYC]);
    await userEvent.click(
      screen.getByRole("button", { name: `Przesuń ${WYC} w górę` }),
    );
    expect(kolejnosc()).toEqual([WYC, POMPKI]);
    // Nieaktywna strzałka nic nie zmienia
    await userEvent.click(
      screen.getByRole("button", { name: `Przesuń ${WYC} w górę` }),
    );
    expect(kolejnosc()).toEqual([WYC, POMPKI]);

    await userEvent.click(screen.getByRole("button", { name: `Usuń ${WYC}` }));
    expect(kolejnosc()).toEqual([POMPKI]);
    expect(
      within(screen.getByTestId("wiersz-cwiczenia")).getByText("1"),
    ).toBeInTheDocument();
  });

  it("zapis zmian: id, kolejność, przerwy w sekundach; komunikat „zapisano”", async () => {
    render(<TemplateEditor data={dane()} />);
    await userEvent.click(
      screen.getByRole("button", { name: `Przesuń ${POMPKI} w górę` }),
    );
    await userEvent.click(zapisz());
    expect(saveTemplate).toHaveBeenCalledWith({
      id: SZABLON_PUSH,
      name: "Push",
      weekdays: [4],
      startTime: "15:00",
      items: [
        {
          exerciseName: POMPKI,
          setsCount: 3,
          repsText: "8–10",
          restS: 90,
        },
        { exerciseName: WYC, setsCount: 4, repsText: "5", restS: 120 },
      ],
    });
    expect(push).toHaveBeenCalledWith(
      `/sport/szablony?komunikat=zapisano&nazwa=${encodeURIComponent("Push")}`,
    );
  });

  it("zła przerwa blokuje zapis z komunikatem", async () => {
    render(<TemplateEditor data={dane()} />);
    const przerwa = screen.getByLabelText(`${WYC}: przerwa`);
    await userEvent.clear(przerwa);
    await userEvent.type(przerwa, "dwie");
    await userEvent.click(zapisz());
    expect(saveTemplate).not.toHaveBeenCalled();
    expect(przerwa).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getByText("Przerwa w formacie m:ss, np. 2:00."),
    ).toBeInTheDocument();
  });

  it("błąd serwera zostaje na ekranie, bez przejścia", async () => {
    saveTemplate.mockResolvedValue({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
    render(<TemplateEditor data={dane()} />);
    await userEvent.click(zapisz());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nie udało się zapisać. Spróbuj ponownie.",
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("„Usuń szablon” usuwa i wraca z komunikatem „usunięto”", async () => {
    render(<TemplateEditor data={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: "Usuń szablon" }));
    expect(deleteTemplate).toHaveBeenCalledWith(SZABLON_PUSH);
    expect(push).toHaveBeenCalledWith(
      `/sport/szablony?komunikat=usunieto&nazwa=${encodeURIComponent("Push")}`,
    );
  });

  it("„Anuluj” wraca do listy", () => {
    render(<TemplateEditor data={dane()} />);
    for (const a of screen.getAllByRole("link", { name: "Anuluj" }))
      expect(a).toHaveAttribute("href", "/sport/szablony");
  });
});

describe("TemplateEditor — telefon", () => {
  const naglowekTelefonu = () =>
    screen
      .getAllByRole("banner")
      .find((h) => h.classList.contains("m-head")) as HTMLElement;

  it("nagłówek .m-head: wstecz do listy, tytuł i „Zapisz” zapisują szablon", async () => {
    saveTemplate.mockResolvedValue({ ok: true, id: "t1" });
    render(<TemplateEditor data={dane()} />);
    const g = within(naglowekTelefonu());
    expect(g.getByRole("link", { name: "Wstecz" })).toHaveAttribute(
      "href",
      "/sport/szablony",
    );
    expect(g.getByRole("heading", { name: "Edytuj szablon" })).toBeVisible();
    await userEvent.click(g.getByRole("button", { name: "Zapisz" }));
    expect(saveTemplate).toHaveBeenCalledTimes(1);
    // Okruszki web znikają na telefonie
    expect(
      screen.getByRole("navigation", { name: "Okruszki" }).closest("header"),
    ).toHaveClass("max-[799px]:hidden");
  });

  it("nowy szablon: „Zapisz” w nagłówku ma aria-disabled bez nazwy i ćwiczeń", () => {
    render(<TemplateEditor data={dane(true)} />);
    expect(
      within(naglowekTelefonu()).getByRole("button", { name: "Zapisz" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("dni tygodnia: siatka 7 kolumn, stopka z samym „Usuń szablon” (tylko edycja)", () => {
    const { unmount } = render(<TemplateEditor data={dane()} />);
    expect(screen.getByRole("group", { name: "Dni tygodnia" })).toHaveClass(
      "max-[799px]:grid-cols-7",
    );
    const stopka = screen.getByTestId("stopka-szablonu");
    expect(stopka).not.toHaveClass("max-[799px]:hidden");
    expect(stopka.firstElementChild).toHaveClass("max-[799px]:hidden");
    unmount();
    render(<TemplateEditor data={dane(true)} />);
    expect(screen.getByTestId("stopka-szablonu")).toHaveClass(
      "max-[799px]:hidden",
    );
  });
});
