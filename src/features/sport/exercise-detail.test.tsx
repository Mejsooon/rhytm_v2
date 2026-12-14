import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { refresh, push, openGymLog, renameExercise, setExerciseBodyweight, toastError } = vi.hoisted(() => ({
  push: vi.fn(),
  openGymLog: vi.fn(),
  refresh: vi.fn(),
  renameExercise: vi.fn(),
  setExerciseBodyweight: vi.fn(),
  toastError: vi.fn(),
}));
const router = { refresh, push };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("./actions", () => ({ renameExercise, setExerciseBodyweight }));
vi.mock("./gym-actions", () => ({ openGymLog }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { ExerciseDetail } from "./exercise-detail";
import type { ExerciseData, SessionSets } from "./load-sport";
import { seriaTreningu } from "./gym-test-data";
import { WYCISKANIE } from "./sport-test-data";

const sesja = (id: string, dzien: string, sets: SessionSets["sets"], zmiany: Partial<SessionSets> = {}): SessionSets => ({
  sessionId: id,
  startLocal: `${dzien}T16:00:00`,
  title: "Push",
  completed: true,
  sets,
  ...zmiany,
});

// Dziś = czw 19.11.2026. E 10.02 50×10 (1RM 66,5) · A 10.09 60×10 (80,0) · B 15.10 70×5 (81,5, REKORD)
// · C 05.11 72,5×5 (84,5, REKORD) + 60×12 · D 12.11 70×6 (84,0) + niezrobiona 80×5
function dane(zmiany: Partial<ExerciseData> = {}): ExerciseData {
  return {
    today: "2026-11-19",
    profile: {
      timezone: "Europe/Warsaw",
      weekStart: "mon",
      clock: "24",
      weightKg: 72,
      workoutsGoalOn: true,
      weeklyWorkoutsGoal: 3,
      kmGoalOn: true,
      weeklyKmGoal: 25,
    },
    exercise: {
      id: WYCISKANIE,
      user_id: "u1",
      name: "Wyciskanie na ławce",
      muscle_group: "Klatka",
      created_at: null,
      bodyweight: false,
      kind: null,
      equipment: null,
      note: null,
      rest_s: null,
      hidden: false,
    },
    history: [
      sesja("se", "2026-02-10", [seriaTreningu("e1", "se", WYCISKANIE, 1, 1, 50, 10, true)]),
      sesja("sa", "2026-09-10", [seriaTreningu("a1", "sa", WYCISKANIE, 1, 1, 60, 10, true)]),
      sesja("sb", "2026-10-15", [seriaTreningu("b1", "sb", WYCISKANIE, 1, 1, 70, 5, true)]),
      sesja("sc", "2026-11-05", [seriaTreningu("c1", "sc", WYCISKANIE, 1, 1, 72.5, 5, true), seriaTreningu("c2", "sc", WYCISKANIE, 1, 2, 60, 12, true)], {
        note: "Ostatnia seria ciężko",
      }),
      sesja("sd", "2026-11-12", [seriaTreningu("d1", "sd", WYCISKANIE, 1, 1, 70, 6, true), seriaTreningu("d2", "sd", WYCISKANIE, 1, 2, 80, 5, false)]),
    ],
    templateName: "Push",
    templateId: null,
    repsText: "5–8",
    next: null,
    nextLive: false,
    ...zmiany,
  };
}

const odczyt = (k: string) => screen.getByRole("group", { name: k });
const sekcja = (nazwa: RegExp) => screen.getByRole("region", { name: nazwa });
const wierszeHistorii = () => screen.getAllByRole("button", { name: /^Pokaż serie/ });
const przycisk = (nazwa: string) => screen.getByRole("button", { name: nazwa });

beforeEach(() => {
  vi.clearAllMocks();
  renameExercise.mockResolvedValue({ ok: true });
  setExerciseBodyweight.mockResolvedValue({ ok: true });
});

describe("ExerciseDetail", () => {
  it("zmiana miary i zakresu zmienia wartość wykresu", async () => {
    render(<ExerciseDetail data={dane()} />);
    // 3 mies.: A 80,0 → D 84,0
    expect(screen.getByTestId("liczba-wykresu")).toHaveTextContent("84,0");
    expect(screen.getByTestId("zmiana-wykresu")).toHaveTextContent("+4,0 od 10.09");
    expect(screen.getAllByTestId("punkt-wykresu")).toHaveLength(4);
    await userEvent.click(przycisk("Wszystko"));
    expect(screen.getByTestId("zmiana-wykresu")).toHaveTextContent("+17,5 od 10.02");
    expect(screen.getAllByTestId("punkt-wykresu")).toHaveLength(5);
    await userEvent.click(przycisk("Najcięższa seria"));
    expect(screen.getByTestId("liczba-wykresu")).toHaveTextContent("70");
    await userEvent.click(przycisk("Objętość"));
    expect(screen.getByTestId("liczba-wykresu")).toHaveTextContent("420");
  });

  it("dymek punktu pokazuje serie treningu", async () => {
    render(<ExerciseDetail data={dane()} />);
    await userEvent.hover(screen.getByRole("button", { name: "05.11: 84,5 kg" }));
    expect(screen.getByRole("tooltip")).toHaveTextContent("czw. 05.11");
    expect(screen.getByRole("tooltip")).toHaveTextContent("72,5×5 · 60×12");
  });

  it("zakres bez treningów wraca do całej historii z uwagą", async () => {
    render(<ExerciseDetail data={dane({ today: "2027-06-01" })} />);
    expect(screen.getByText(/Brak treningów w ostatnich 3 miesiącach/)).toBeInTheDocument();
    expect(screen.getAllByTestId("punkt-wykresu")).toHaveLength(5);
    await userEvent.click(przycisk("Wszystko"));
    expect(screen.queryByText(/Brak treningów w ostatnich/)).not.toBeInTheDocument();
  });

  it("jeden trening: wykres i odczyt bez porównań", () => {
    const d = dane();
    const { container } = render(<ExerciseDetail data={{ ...d, history: d.history.slice(4) }} />);
    expect(screen.getAllByTestId("punkt-wykresu")).toHaveLength(1);
    expect(screen.getByTestId("liczba-wykresu")).toHaveTextContent("84,0");
    expect(screen.queryByTestId("zmiana-wykresu")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /^Postęp od/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /niż|Tyle samo/ })).not.toBeInTheDocument();
    expect(odczyt("Objętość ostatnio")).toHaveTextContent("pierwszy trening");
    expect(container.innerHTML).not.toMatch(/NaN/);
    // rekord bez porównania nie jest „nowy”
    expect(screen.queryByText("nowy")).not.toBeInTheDocument();
  });

  it("odczyt: znaczek do poprzedniego treningu i postęp od pierwszego", () => {
    render(<ExerciseDetail data={dane()} />);
    expect(odczyt("Szac. 1RM")).toHaveTextContent("84,0");
    expect(within(odczyt("Szac. 1RM")).getByRole("img", { name: /^−0,5 kg mniej|0,5 kg mniej niż 05.11/ })).toBeInTheDocument();
    expect(odczyt("Postęp od lutego")).toHaveTextContent("+20");
  });

  it("historia pokazuje 5 wierszy i rozwija całość", async () => {
    const history = [1, 2, 3, 4, 5, 6].map((n) =>
      sesja(`s${n}`, `2026-10-0${n}`, [seriaTreningu(`x${n}`, `s${n}`, WYCISKANIE, 1, 1, 60, 5, true)], n === 6 ? { note: "Po przerwie" } : {}),
    );
    render(<ExerciseDetail data={dane({ history })} />);
    expect(wierszeHistorii()).toHaveLength(5);
    // pierwszy wiersz (najnowszy) jest rozwinięty: tabela serii, notatka i link do treningu
    expect(wierszeHistorii()[0]).toHaveAttribute("aria-expanded", "true");
    expect(wierszeHistorii()[1]).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(/Po przerwie/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "pokaż trening" })).toHaveAttribute("href", "/sport/trening/s6");
    await userEvent.click(przycisk("Pokaż wszystkie (6)"));
    expect(wierszeHistorii()).toHaveLength(6);
    await userEvent.click(przycisk("Pokaż mniej"));
    expect(wierszeHistorii()).toHaveLength(5);
    // drugi wiersz rozwija się i zwija
    await userEvent.click(wierszeHistorii()[1]);
    expect(wierszeHistorii()[1]).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(wierszeHistorii()[0]);
    expect(wierszeHistorii()[0]).toHaveAttribute("aria-expanded", "false");
  });

  it("rozgrzewka widać w historii jako R, a rekordów nie liczy", async () => {
    const w = { ...seriaTreningu("r1", "sa", WYCISKANIE, 1, 1, 100, 5, true), set_type: "W" };
    const history = [sesja("sa", "2026-11-12", [w, seriaTreningu("r2", "sa", WYCISKANIE, 1, 2, 70, 6, true)])];
    render(<ExerciseDetail data={dane({ history })} />);
    expect(wierszeHistorii()[0].closest("tr")).toHaveTextContent("R 100×5");
    expect(sekcja(/Rekordy/)).not.toHaveTextContent("100");
  });

  it("rekord ma znaczek „nowy” tylko z ostatniego treningu", () => {
    const { unmount } = render(<ExerciseDetail data={dane()} />);
    expect(screen.queryByText("nowy")).not.toBeInTheDocument();
    unmount();
    const d = dane();
    const history = [...d.history, sesja("sf", "2026-11-18", [seriaTreningu("f1", "sf", WYCISKANIE, 1, 1, 100, 5, true)])];
    render(<ExerciseDetail data={{ ...d, history }} />);
    expect(within(sekcja(/Rekordy/)).getAllByText("nowy").length).toBeGreaterThan(0);
  });

  it("niedokończony trening nie liczy się nigdzie", () => {
    const d = dane();
    const history = [...d.history, sesja("sz", "2026-11-19", [seriaTreningu("z1", "sz", WYCISKANIE, 1, 1, 100, 5, true)], { completed: false })];
    render(<ExerciseDetail data={{ ...d, history }} />);
    expect(wierszeHistorii()).toHaveLength(5);
    expect(sekcja(/Rekordy/)).not.toHaveTextContent("100");
  });

  it("numeracja prawej kolumny idzie dalej po lewej, także przy pustej historii", () => {
    const next = { date: "2026-11-26", startMin: 900, title: "Push", sessionId: null, templateId: "t1" } as ExerciseData["next"];
    const { unmount } = render(<ExerciseDetail data={dane({ next })} />);
    expect(sekcja(/Historia/)).toHaveTextContent(":: 03");
    expect(sekcja(/Następny trening/)).toHaveTextContent(":: 04");
    expect(sekcja(/Rekordy/)).toHaveTextContent(":: 05");
    expect(sekcja(/Jak liczymy/)).toHaveTextContent(":: 06");
    unmount();
    render(<ExerciseDetail data={dane({ next, history: [] })} />);
    expect(sekcja(/Historia/)).toHaveTextContent(":: 02");
    expect(sekcja(/Następny trening/)).toHaveTextContent(":: 03");
  });

  it("trwający trening ma plakietkę „trwa”", () => {
    const next = { date: "2026-11-19", startMin: 900, title: "Push", sessionId: "s9", templateId: "t1" } as ExerciseData["next"];
    render(<ExerciseDetail data={dane({ next, nextLive: true })} />);
    expect(sekcja(/Następny trening/)).toHaveTextContent("trwa");
    expect(sekcja(/Następny trening/)).not.toHaveTextContent("zaplanowany");
  });

  it("zmiana zaokrąglona do zera nie ma znaku ani znaczka", () => {
    const history = [
      sesja("sa", "2026-11-05", [seriaTreningu("a1", "sa", WYCISKANIE, 1, 1, 70, 6, true)]),
      sesja("sb", "2026-11-12", [seriaTreningu("b1", "sb", WYCISKANIE, 1, 1, 70, 6, true)]),
    ];
    const { container } = render(<ExerciseDetail data={dane({ history })} />);
    expect(screen.getByTestId("zmiana-wykresu")).toHaveTextContent("bez zmian od 05.11");
    expect(container.textContent).not.toMatch(/\+0,0|\+0 /);
    expect(within(odczyt("Szac. 1RM")).getByRole("img", { name: /Tyle samo/ })).toBeInTheDocument();
  });

  it("najwięcej powtórzeń: przy remisie cięższa seria", () => {
    const history = [
      sesja("sa", "2026-08-20", [seriaTreningu("a1", "sa", WYCISKANIE, 1, 1, 57.5, 6, true)]),
      sesja("sb", "2026-11-12", [seriaTreningu("b1", "sb", WYCISKANIE, 1, 1, 70, 6, true)]),
    ];
    render(<ExerciseDetail data={dane({ history })} />);
    expect(sekcja(/Rekordy/)).toHaveTextContent("Najwięcej powtórzeń70 × 6nowy12.11");
  });

  it("rozgrzewka w tabeli serii ma „—” w objętości", () => {
    const w = { ...seriaTreningu("r1", "sa", WYCISKANIE, 1, 1, 100, 5, true), set_type: "W" };
    render(<ExerciseDetail data={dane({ history: [sesja("sa", "2026-11-12", [w, seriaTreningu("r2", "sa", WYCISKANIE, 1, 2, 70, 6, true)])] })} />);
    expect(screen.getByText("100 kg").closest("tr")).toHaveTextContent("R100 kg5—");
  });

  it("nagłówkowy „Zapisz trening” otwiera wpis z szablonu tego ćwiczenia", async () => {
    openGymLog.mockResolvedValue({ ok: true, id: "nowy" });
    render(<ExerciseDetail data={dane({ templateId: "t1" })} />);
    await userEvent.click(przycisk("Zapisz trening"));
    expect(openGymLog).toHaveBeenCalledWith({ date: "2026-11-19", templateId: "t1" });
  });

  it("bez treningów: spokojny pusty stan z „Zapisz trening”", async () => {
    openGymLog.mockResolvedValue({ ok: true, id: "nowy" });
    const { container } = render(<ExerciseDetail data={dane({ history: [] })} />);
    expect(container.innerHTML).not.toMatch(/NaN/);
    expect(screen.queryByTestId("liczba-wykresu")).not.toBeInTheDocument();
    await userEvent.click(przycisk("Zapisz trening"));
    expect(openGymLog).toHaveBeenCalledWith({ date: "2026-11-19" });
    expect(push).toHaveBeenCalledWith("/sport/trening/nowy");
  });
});

describe("ExerciseDetail: rodzaje ćwiczeń", () => {
  const z = (kind: string, bodyweight: boolean, history: SessionSets[], profil: Partial<ExerciseData["profile"]> = {}) => {
    const d = dane();
    return { ...d, history, profile: { ...d.profile, ...profil }, exercise: { ...d.exercise, kind, bodyweight } };
  };

  it("masa ciała: tylko powtórzenia, bez kilogramów, 1RM i przełącznika", () => {
    const history = [
      sesja("sa", "2026-11-05", [seriaTreningu("a1", "sa", WYCISKANIE, 1, 1, null, 10, true)]),
      sesja("sb", "2026-11-12", [seriaTreningu("b1", "sb", WYCISKANIE, 1, 1, null, 12, true)]),
    ];
    const { container } = render(<ExerciseDetail data={z("bw", true, history)} />);
    expect(odczyt("Najwięcej powtórzeń")).toHaveTextContent("12powt.");
    expect(screen.queryByRole("group", { name: "Szac. 1RM" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Szac. 1RM" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByText(/Jak liczymy 1RM/)).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\bkg\b|NaN/);
  });

  it("czas i dystans mają własne miary", async () => {
    const czas = [sesja("sa", "2026-11-12", [{ ...seriaTreningu("a1", "sa", WYCISKANIE, 1, 1, null, null, true), duration_s: 75 }])];
    const { unmount } = render(<ExerciseDetail data={z("dur", false, czas)} />);
    expect(odczyt("Najdłuższa seria")).toHaveTextContent("01:15");
    expect(screen.getByRole("button", { name: "Łączny czas" })).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    unmount();
    const dyst = [sesja("sa", "2026-11-12", [{ ...seriaTreningu("a1", "sa", WYCISKANIE, 1, 1, null, null, true), distance_km: 5, duration_s: 1500 }])];
    render(<ExerciseDetail data={z("dist", false, dyst)} />);
    expect(odczyt("Najdłuższy dystans")).toHaveTextContent("5km");
    expect(screen.getByRole("button", { name: "Dystans" })).toBeInTheDocument();
  });

  it("masa ciała z obciążeniem bez wagi w profilu: wskazówka z linkiem do profilu, bez NaN", () => {
    const history = [sesja("sa", "2026-11-12", [seriaTreningu("a1", "sa", WYCISKANIE, 1, 1, 10, 8, true)])];
    const { container } = render(<ExerciseDetail data={z("wbw", true, history, { weightKg: null })} />);
    expect(screen.getByRole("link", { name: "profilu" })).toHaveAttribute("href", "/ustawienia/ogolne");
    expect(screen.queryByRole("group", { name: "Szac. 1RM" })).not.toBeInTheDocument();
    expect(odczyt("Najwięcej powtórzeń")).toHaveTextContent("8");
    expect(container.innerHTML).not.toMatch(/NaN/);
  });
});

describe("ExerciseDetail: „Z masą ciała”", () => {
  it("przełącznik pokazuje flagę ćwiczenia", () => {
    render(<ExerciseDetail data={dane()} />);
    expect(screen.getByRole("switch", { name: "Z masą ciała" })).toHaveAttribute("aria-checked", "false");
  });

  it("Z masą ciała przelicza 1RM i zapisuje ustawienie", async () => {
    render(<ExerciseDetail data={dane()} />);
    expect(screen.getByTestId("liczba-wykresu")).toHaveTextContent("84,0");
    await userEvent.click(screen.getByRole("switch", { name: "Z masą ciała" }));
    // D: (72 + 70) × (1 + 6/30) = 170,5; wykres, odczyt i podtytuł liczą z wagą z profilu (licznik odczytu dochodzi do wartości z animacją)
    expect(screen.getByTestId("liczba-wykresu")).toHaveTextContent("170,5");
    expect(odczyt("Szac. 1RM")).toHaveTextContent("z serii +70 × 6");
    expect(screen.getByText(/liczone z masą ciała \(72 kg\)/)).toBeInTheDocument();
    expect(setExerciseBodyweight).toHaveBeenCalledWith(WYCISKANIE, true);
    expect(refresh).toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("klik w napis też przełącza", async () => {
    render(<ExerciseDetail data={dane()} />);
    await userEvent.click(screen.getByText("Z masą ciała"));
    expect(setExerciseBodyweight).toHaveBeenCalledWith(WYCISKANIE, true);
  });

  it("błąd zapisu cofa przełącznik i liczby, i pokazuje toast", async () => {
    setExerciseBodyweight.mockResolvedValue({ ok: false, message: "Nie znaleziono ćwiczenia." });
    render(<ExerciseDetail data={dane()} />);
    const sw = screen.getByRole("switch", { name: "Z masą ciała" });
    await userEvent.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTestId("liczba-wykresu")).toHaveTextContent("84,0");
    expect(toastError).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  });

  it("wyjątek akcji też cofa przełącznik", async () => {
    setExerciseBodyweight.mockRejectedValue(new Error("sieć"));
    render(<ExerciseDetail data={dane()} />);
    const sw = screen.getByRole("switch", { name: "Z masą ciała" });
    await userEvent.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(toastError).toHaveBeenCalled();
  });

  it("drugie kliknięcie w trakcie zapisu jest ignorowane", async () => {
    let zakoncz: (v: { ok: true }) => void = () => {};
    setExerciseBodyweight.mockImplementationOnce(() => new Promise((r) => (zakoncz = r)));
    render(<ExerciseDetail data={dane()} />);
    const sw = screen.getByRole("switch", { name: "Z masą ciała" });
    await userEvent.click(sw);
    await userEvent.click(sw);
    expect(setExerciseBodyweight).toHaveBeenCalledTimes(1);
    expect(sw).toHaveAttribute("aria-checked", "true");
    zakoncz({ ok: true });
  });
});

describe("ExerciseDetail: następny trening", () => {
  const wystapienie = { date: "2026-11-26", startMin: 900, title: "Push", sessionId: null, templateId: "t1" } as ExerciseData["next"];

  it("wystąpienie szablonu: cel i „Zapisz trening” otwiera wpis tego szablonu", async () => {
    openGymLog.mockResolvedValue({ ok: true, id: "nowy" });
    render(<ExerciseDetail data={dane({ next: wystapienie })} />);
    // Ostatnio 70 × 6 w zakresie 5–8 → +1 powtórzenie
    expect(screen.getByTestId("cel")).toHaveTextContent("70 × 7");
    expect(screen.getByTestId("cel")).toHaveTextContent("ostatnio 70 × 6 · +1 powtórzenie");
    await userEvent.click(within(sekcja(/Następny trening/)).getByRole("button", { name: "Zapisz trening" }));
    expect(openGymLog).toHaveBeenCalledWith({ date: "2026-11-26", start: "15:00", templateId: "t1", occurrenceDate: "2026-11-26" });
    expect(push).toHaveBeenCalledWith("/sport/trening/nowy");
  });

  it("istniejąca sesja: link do jej wpisu", () => {
    render(<ExerciseDetail data={dane({ next: { ...wystapienie!, sessionId: "s9" } })} />);
    expect(within(sekcja(/Następny trening/)).getByRole("link", { name: "Zapisz trening" })).toHaveAttribute("href", "/sport/trening/s9");
    expect(openGymLog).not.toHaveBeenCalled();
  });

  it("błąd otwarcia wpisu pokazuje toast i odblokowuje przycisk", async () => {
    openGymLog.mockResolvedValue({ ok: false, message: "Nie znaleziono szablonu." });
    render(<ExerciseDetail data={dane({ next: wystapienie })} />);
    const b = within(sekcja(/Następny trening/)).getByRole("button", { name: "Zapisz trening" });
    await userEvent.click(b);
    expect(toastError).toHaveBeenCalledWith("Nie znaleziono szablonu.");
    expect(push).not.toHaveBeenCalled();
    expect(b).toBeEnabled();
  });

  it("bez zaplanowanego treningu nie ma karty", () => {
    render(<ExerciseDetail data={dane()} />);
    expect(screen.queryByRole("region", { name: /Następny trening/ })).not.toBeInTheDocument();
  });
});

describe("ExerciseDetail: „Zmień nazwę”", () => {
  const otworz = async () => {
    const user = userEvent.setup();
    render(<ExerciseDetail data={dane()} />);
    await user.click(przycisk("Zmień nazwę"));
    return { user, pole: screen.getByRole("textbox", { name: "Nazwa ćwiczenia" }) };
  };

  it("zapisuje nową nazwę i odświeża stronę", async () => {
    const { user, pole } = await otworz();
    expect(pole).toHaveValue("Wyciskanie na ławce");
    await user.clear(pole);
    await user.type(pole, "Wyciskanie sztangi");
    await user.click(przycisk("Zapisz"));
    expect(renameExercise).toHaveBeenCalledWith(WYCISKANIE, "Wyciskanie sztangi");
    expect(refresh).toHaveBeenCalled();
  });

  it("zajęta nazwa: błąd przy polu, okno zostaje", async () => {
    renameExercise.mockResolvedValue({ ok: false, message: "Masz już ćwiczenie o tej nazwie." });
    const { user, pole } = await otworz();
    await user.clear(pole);
    await user.type(pole, "Przysiad");
    await user.click(przycisk("Zapisz"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Masz już ćwiczenie o tej nazwie.");
    expect(pole).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("wyjątek przy zapisie pokazuje komunikat o błędzie zapisu", async () => {
    renameExercise.mockRejectedValue(new Error("sieć"));
    const { user, pole } = await otworz();
    await user.type(pole, "x");
    await user.click(przycisk("Zapisz"));
    expect(await screen.findByText("Nie udało się zapisać. Spróbuj ponownie.")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("Enter w trakcie zapisu nie wysyła drugiego żądania", async () => {
    renameExercise.mockReturnValue(new Promise(() => {}));
    const { user, pole } = await otworz();
    await user.type(pole, "x{Enter}{Enter}");
    expect(renameExercise).toHaveBeenCalledTimes(1);
  });
});
