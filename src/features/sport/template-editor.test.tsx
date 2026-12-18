import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  push: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
  saveTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
  showLimit: vi.fn(),
  saveExercise: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));
vi.mock("@/features/plan/limits", () => ({ showLimit: m.showLimit }));
vi.mock("./exercise-actions", () => ({ saveExercise: m.saveExercise }));
vi.mock("./actions", () => ({ saveTemplate: m.saveTemplate, deleteTemplate: m.deleteTemplate }));

import { sportData, TEMPLATE_PUSH, BENCH_PRESS } from "./sport-test-data";
import { TemplateEditor, type TemplateEditorData } from "./template-editor";

const WYC = "Wyciskanie na ławce";
const POMPKI = "Pompki na poręczach";

function dane(nowy = false): TemplateEditorData {
  const s = sportData();
  return { profile: s.profile, exercises: s.exercises, template: nowy ? null : s.templates[0], used: [] };
}

const zapisz = () => screen.getByRole("button", { name: "Zapisz szablon" });
// Nazwy ćwiczeń w kolejności wierszy tabeli
const kolejnosc = () => screen.getAllByRole("row").slice(1).map((w) => w.getAttribute("aria-label"));
const szukaj = () => screen.getByRole("searchbox", { name: "Szukaj ćwiczenia" });

beforeEach(() => {
  vi.clearAllMocks();
  m.saveTemplate.mockResolvedValue({ ok: true, id: TEMPLATE_PUSH });
});

describe("TemplateEditor", () => {
  it("pusta nazwa i brak ćwiczeń blokują zapis", async () => {
    render(<TemplateEditor data={dane(true)} />);
    await userEvent.click(zapisz());
    expect(screen.getByText("Wpisz nazwę szablonu.")).toBeInTheDocument();
    expect(m.saveTemplate).not.toHaveBeenCalled();

    // Sama nazwa nie wystarczy
    await userEvent.type(screen.getByRole("textbox", { name: "Nazwa szablonu" }), "Push");
    expect(screen.queryByText("Wpisz nazwę szablonu.")).not.toBeInTheDocument();
    await userEvent.click(zapisz());
    expect(screen.getByText("Dodaj przynajmniej jedno ćwiczenie.")).toBeInTheDocument();
    expect(m.saveTemplate).not.toHaveBeenCalled();
  });

  it("nieznana nazwa otwiera okno, a zapisane ćwiczenie trafia do szablonu z celem swojego pomiaru", async () => {
    m.saveExercise.mockResolvedValue({ ok: true, id: "n1" });
    const d = dane();
    const { rerender } = render(<TemplateEditor data={d} />);
    await userEvent.type(szukaj(), "Rozciąganie bioder{Enter}");
    const okno = within(screen.getByRole("dialog", { name: "Nowe ćwiczenie" }));
    expect(okno.getByRole("textbox", { name: "Nazwa" })).toHaveValue("Rozciąganie bioder");
    await userEvent.click(okno.getByRole("radio", { name: "Nogi" }));
    await userEvent.click(okno.getByRole("radio", { name: /^Czas/ }));
    await userEvent.click(okno.getByRole("button", { name: "Dodaj do szablonu" }));
    expect(m.saveExercise).toHaveBeenCalledWith({ name: "Rozciąganie bioder", group: "Nogi", equipment: "", kind: "dur", restS: null, note: "" });
    expect(kolejnosc()).toEqual([WYC, POMPKI, "Rozciąganie bioder"]);
    expect(screen.getByRole("textbox", { name: "czas: Rozciąganie bioder" })).toHaveValue("45 s");
    expect(m.toast).toHaveBeenCalledWith("Dodano „Rozciąganie bioder” do szablonu i do Ćwiczeń");
    // Zapis ćwiczenia odświeża dane ekranu: niezapisany szablon zostaje, a następne świeże dane zaczynają od nowa
    rerender(<TemplateEditor data={{ ...d }} />);
    expect(kolejnosc()).toHaveLength(3);
    rerender(<TemplateEditor data={{ ...d }} />);
    expect(kolejnosc()).toEqual([WYC, POMPKI]);
  });

  it("Enter dodaje pierwsze z listy; ukrytych ćwiczeń na liście nie ma", async () => {
    const d = dane(true);
    render(<TemplateEditor data={{ ...d, exercises: [...d.exercises, { ...d.exercises[0], id: "u1", name: "Deska", hidden: true }] }} />);
    await userEvent.type(szukaj(), "deska{Enter}");
    expect(screen.queryAllByRole("dialog")).toHaveLength(0);
    expect(screen.queryAllByRole("row")).toHaveLength(1);
    await userEvent.type(szukaj(), "wykro{Enter}");
    expect(kolejnosc()).toEqual(["Wykroki"]);
  });

  it("edycja własnego ćwiczenia zmienia nazwę i cel w wierszu", async () => {
    m.saveExercise.mockResolvedValue({ ok: true, id: BENCH_PRESS });
    const d = dane();
    const t = d.template!;
    const nazwa = "Unoszenie nóg";
    render(
      <TemplateEditor
        data={{ ...d, exercises: d.exercises.map((e) => (e.id === BENCH_PRESS ? { ...e, name: nazwa } : e)), template: { ...t, items: [{ ...t.items[0], exerciseName: nazwa }] } }}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: `Edytuj ćwiczenie: ${nazwa}` }));
    const okno = within(screen.getByRole("dialog", { name: "Edytuj ćwiczenie" }));
    await userEvent.type(okno.getByRole("textbox", { name: "Nazwa" }), " w zwisie");
    await userEvent.click(okno.getByRole("radio", { name: /^Czas/ }));
    await userEvent.click(okno.getByRole("button", { name: "Zapisz zmiany" }));
    expect(m.saveExercise).toHaveBeenCalledWith(expect.objectContaining({ id: BENCH_PRESS, name: "Unoszenie nóg w zwisie", kind: "dur", restS: 120 }));
    expect(screen.getByRole("textbox", { name: "czas: Unoszenie nóg w zwisie" })).toHaveValue("45 s");
  });

  it("otwarty z okna planu wraca do niego z nowym szablonem", async () => {
    render(<TemplateEditor data={dane(true)} plan="plan=2026-11-20&od=18%3A00&szablon=pusty" />);
    expect(screen.getByRole("link", { name: "Anuluj" })).toHaveAttribute("href", "/sport?plan=2026-11-20&od=18%3A00&szablon=pusty");
    await userEvent.type(screen.getByRole("textbox", { name: "Nazwa szablonu" }), "Nogi");
    await userEvent.type(szukaj(), "wykro{Enter}");
    await userEvent.click(zapisz());
    expect(m.push).toHaveBeenCalledWith(`/sport?plan=2026-11-20&od=18%3A00&szablon=${TEMPLATE_PUSH}`);
  });

  it("ćwiczenie z biblioteki dodaje klik, a dodane znika z listy", async () => {
    render(<TemplateEditor data={dane(true)} />);
    await userEvent.type(szukaj(), "hip thrust");
    await userEvent.click(screen.getByRole("button", { name: /^Hip thrust/ }));
    expect(kolejnosc()).toEqual(["Hip thrust"]);
    expect(screen.queryByRole("button", { name: /^Hip thrust/ })).not.toBeInTheDocument();
  });

  it("godzina startu pokazuje się przy wybranych dniach i zapisuje z szablonem", async () => {
    render(<TemplateEditor data={dane()} />);
    // Push ma czwartek i godzinę 15:00
    expect(screen.getByRole("button", { name: "Godzina startu" })).toHaveTextContent("15:00");
    await userEvent.click(screen.getByRole("button", { name: "Godzina startu" }));
    await userEvent.click(await screen.findByRole("button", { name: "18" }));
    await userEvent.click(await screen.findByRole("button", { name: ":30" }));
    await userEvent.click(zapisz());
    expect(m.saveTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ id: TEMPLATE_PUSH, weekdays: [4], startTime: "18:30" }),
    );
    // Bez dni pola nie ma
    await userEvent.click(screen.getByRole("button", { name: "czwartek" }));
    expect(screen.queryByRole("button", { name: "Godzina startu" })).not.toBeInTheDocument();
  });

  it("zapis nowego szablonu: dane, toast i powrót do listy", async () => {
    render(<TemplateEditor data={dane(true)} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Nazwa szablonu" }), " Nogi ");
    await userEvent.click(screen.getByRole("button", { name: "niedziela" }));
    await userEvent.click(screen.getByRole("button", { name: "poniedziałek" }));
    await userEvent.type(szukaj(), "hip thrust");
    await userEvent.click(screen.getByRole("button", { name: /^Hip thrust/ }));
    const przerwa = screen.getByRole("textbox", { name: "Przerwa: Hip thrust" });
    await userEvent.clear(przerwa);
    await userEvent.type(przerwa, "1:45");
    await userEvent.click(zapisz());
    expect(m.saveTemplate).toHaveBeenCalledWith({
      name: "Nogi",
      weekdays: [1, 7],
      startTime: "17:00",
      items: [{ exerciseName: "Hip thrust", setsCount: 3, repsText: "8–10", restS: 105 }],
    });
    expect(m.toast).toHaveBeenCalledWith("Dodano szablon „Nogi”");
    expect(m.push).toHaveBeenCalledWith("/sport/szablony");
  });

  it("serie zmieniają się w zakresie 1–10, a ćwiczenia przesuwają i usuwają", async () => {
    render(<TemplateEditor data={dane()} />);
    const mniej = screen.getByRole("button", { name: `Mniej serii: ${WYC}` });
    for (let i = 0; i < 6; i++) await userEvent.click(mniej);
    expect(screen.getByTestId(`serie-${WYC}`)).toHaveTextContent("1");
    const wiecej = screen.getByRole("button", { name: `Więcej serii: ${WYC}` });
    for (let i = 0; i < 12; i++) await userEvent.click(wiecej);
    expect(screen.getByTestId(`serie-${WYC}`)).toHaveTextContent("10");

    expect(kolejnosc()).toEqual([WYC, POMPKI]);
    expect(screen.getByRole("button", { name: `Wyżej: ${WYC}` })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: `Wyżej: ${POMPKI}` }));
    expect(kolejnosc()).toEqual([POMPKI, WYC]);
    await userEvent.click(screen.getByRole("button", { name: `Niżej: ${POMPKI}` }));
    expect(kolejnosc()).toEqual([WYC, POMPKI]);
    await userEvent.click(screen.getByRole("button", { name: `Usuń: ${WYC}` }));
    expect(kolejnosc()).toEqual([POMPKI]);
  });

  it("zapis zmian: id, kolejność i przerwy w sekundach; zła przerwa blokuje zapis", async () => {
    render(<TemplateEditor data={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: `Wyżej: ${POMPKI}` }));
    const przerwa = screen.getByRole("textbox", { name: `Przerwa: ${WYC}` });
    await userEvent.clear(przerwa);
    await userEvent.type(przerwa, "2");
    await userEvent.click(zapisz());
    expect(screen.getByText("Przerwa w formacie m:ss, np. 2:00.")).toBeInTheDocument();
    expect(m.saveTemplate).not.toHaveBeenCalled();

    await userEvent.clear(przerwa);
    await userEvent.type(przerwa, "2:30");
    await userEvent.click(zapisz());
    expect(m.saveTemplate).toHaveBeenCalledWith({
      id: TEMPLATE_PUSH,
      name: "Push",
      weekdays: [4],
      startTime: "15:00",
      items: [
        { exerciseName: POMPKI, setsCount: 3, repsText: "8–10", restS: 90 },
        { exerciseName: WYC, setsCount: 4, repsText: "5", restS: 150 },
      ],
    });
    expect(m.toast).toHaveBeenCalledWith("Zapisano szablon „Push”");
  });

  it("błąd serwera zostaje na ekranie, a limit planu otwiera okno limitu", async () => {
    m.saveTemplate.mockResolvedValue({ ok: false, message: "Masz już 3 z 3 szablonów", limit: "templates" });
    render(<TemplateEditor data={dane()} />);
    await userEvent.click(zapisz());
    expect(await screen.findByRole("alert")).toHaveTextContent("Masz już 3 z 3 szablonów");
    expect(m.showLimit).toHaveBeenCalled();
    expect(m.push).not.toHaveBeenCalled();
  });

  it("„Usuń szablon” przechodzi na listę z ?usun=, bez wołania serwera", async () => {
    render(<TemplateEditor data={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: "Usuń szablon" }));
    expect(m.push).toHaveBeenCalledWith(`/sport/szablony?usun=${TEMPLATE_PUSH}`);
    expect(m.deleteTemplate).not.toHaveBeenCalled();
  });

  it("nowy szablon nie ma „Usuń szablon”, a „Anuluj” wraca do listy", () => {
    render(<TemplateEditor data={dane(true)} />);
    expect(screen.queryByRole("button", { name: "Usuń szablon" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "Anuluj" })).toHaveAttribute("href", "/sport/szablony");
  });
});
