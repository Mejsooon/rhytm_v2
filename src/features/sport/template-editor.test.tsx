import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  push: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
  saveTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
  showLimit: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));
vi.mock("@/features/plan/limits", () => ({ showLimit: m.showLimit }));
vi.mock("./actions", () => ({ saveTemplate: m.saveTemplate, deleteTemplate: m.deleteTemplate }));

import { daneSportu, SZABLON_PUSH } from "./sport-test-data";
import { TemplateEditor, type TemplateEditorData } from "./template-editor";

const WYC = "Wyciskanie na ławce";
const POMPKI = "Pompki na poręczach";

function dane(nowy = false): TemplateEditorData {
  const s = daneSportu();
  return { profile: s.profile, exercises: s.exercises, template: nowy ? null : s.templates[0] };
}

const zapisz = () => screen.getByRole("button", { name: "Zapisz szablon" });
// Nazwy ćwiczeń w kolejności wierszy tabeli
const kolejnosc = () => screen.getAllByRole("row").slice(1).map((w) => w.getAttribute("aria-label"));
const szukaj = () => screen.getByRole("searchbox", { name: "Szukaj ćwiczenia" });

beforeEach(() => {
  vi.clearAllMocks();
  m.saveTemplate.mockResolvedValue({ ok: true, id: SZABLON_PUSH });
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

  it("własne ćwiczenie dodaje Enter, z domyślnymi seriami, powtórzeniami i przerwą", async () => {
    render(<TemplateEditor data={dane(true)} />);
    await userEvent.type(szukaj(), "Pull-over z linką{Enter}");
    expect(kolejnosc()).toEqual(["Pull-over z linką"]);
    expect(screen.getByRole("textbox", { name: "Powtórzenia: Pull-over z linką" })).toHaveValue("8–10");
    expect(screen.getByRole("textbox", { name: "Przerwa: Pull-over z linką" })).toHaveValue("1:30");
    expect(szukaj()).toHaveValue("");
    // To samo ćwiczenie drugi raz się nie dodaje
    await userEvent.type(szukaj(), "pull-over z linką{Enter}");
    expect(kolejnosc()).toEqual(["Pull-over z linką"]);
  });

  it("ćwiczenie z biblioteki dodaje klik, a dodane znika z listy", async () => {
    render(<TemplateEditor data={dane(true)} />);
    await userEvent.type(szukaj(), "hip thrust");
    await userEvent.click(screen.getByRole("button", { name: /^Hip thrust/ }));
    expect(kolejnosc()).toEqual(["Hip thrust"]);
    expect(screen.queryByRole("button", { name: /^Hip thrust/ })).not.toBeInTheDocument();
  });

  it("biblioteka idzie w kolejności EXERCISE_LIBRARY, a własne ćwiczenia po niej", () => {
    const d = dane(true);
    render(<TemplateEditor data={{ ...d, exercises: [{ ...d.exercises[0], name: "Aaa własne" }] }} />);
    const nazwy = screen.getAllByRole("button").map((b) => b.textContent ?? "");
    expect(nazwy.findIndex((n) => n.includes("Wyciskanie żołnierskie"))).toBeGreaterThan(-1);
    expect(nazwy.findIndex((n) => n.includes("Wyciskanie żołnierskie"))).toBeLessThan(nazwy.findIndex((n) => n.includes("Wyciskanie hantli nad głowę")));
    expect(nazwy.some((n) => n.includes("Aaa własne"))).toBe(false);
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
      expect.objectContaining({ id: SZABLON_PUSH, weekdays: [4], startTime: "18:30" }),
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
      id: SZABLON_PUSH,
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
    expect(m.push).toHaveBeenCalledWith(`/sport/szablony?usun=${SZABLON_PUSH}`);
    expect(m.deleteTemplate).not.toHaveBeenCalled();
  });

  it("nowy szablon nie ma „Usuń szablon”, a „Anuluj” wraca do listy", () => {
    render(<TemplateEditor data={dane(true)} />);
    expect(screen.queryByRole("button", { name: "Usuń szablon" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "Anuluj" })).toHaveAttribute("href", "/sport/szablony");
  });
});
