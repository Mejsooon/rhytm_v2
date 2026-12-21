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

const BENCH_NAME = "Wyciskanie na ławce";
const DIPS_NAME = "Pompki na poręczach";

function editorData(isNew = false): TemplateEditorData {
  const s = sportData();
  return { profile: s.profile, exercises: s.exercises, template: isNew ? null : s.templates[0], used: [] };
}

const saveButton = () => screen.getByRole("button", { name: "Zapisz szablon" });
const order = () => screen.getAllByRole("row").slice(1).map((r) => r.getAttribute("aria-label"));
const search = () => screen.getByRole("searchbox", { name: "Szukaj ćwiczenia" });

beforeEach(() => {
  vi.clearAllMocks();
  m.saveTemplate.mockResolvedValue({ ok: true, id: TEMPLATE_PUSH });
});

describe("TemplateEditor", () => {
  it("an empty name and no exercises block saving", async () => {
    render(<TemplateEditor data={editorData(true)} />);
    await userEvent.click(saveButton());
    expect(screen.getByText("Wpisz nazwę szablonu.")).toBeInTheDocument();
    expect(m.saveTemplate).not.toHaveBeenCalled();

    // The name alone is not enough
    await userEvent.type(screen.getByRole("textbox", { name: "Nazwa szablonu" }), "Push");
    expect(screen.queryByText("Wpisz nazwę szablonu.")).not.toBeInTheDocument();
    await userEvent.click(saveButton());
    expect(screen.getByText("Dodaj przynajmniej jedno ćwiczenie.")).toBeInTheDocument();
    expect(m.saveTemplate).not.toHaveBeenCalled();
  });

  it("an unknown name opens the dialog, and the saved exercise joins the template with the target of its measurement", async () => {
    m.saveExercise.mockResolvedValue({ ok: true, id: "n1" });
    const d = editorData();
    const { rerender } = render(<TemplateEditor data={d} />);
    await userEvent.type(search(), "Rozciąganie bioder{Enter}");
    const dialog = within(screen.getByRole("dialog", { name: "Jakie to ćwiczenie?" }));
    expect(dialog.getByRole("textbox", { name: "Nazwa" })).toHaveValue("Rozciąganie bioder");
    await userEvent.click(dialog.getByRole("radio", { name: "Nogi" }));
    await userEvent.click(dialog.getByRole("button", { name: "Dalej" }));
    await userEvent.click(screen.getByRole("radio", { name: /^Czas/ }));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj do szablonu" }));
    expect(m.saveExercise).toHaveBeenCalledWith({ name: "Rozciąganie bioder", group: "Nogi", equipment: "", kind: "dur", restS: null, note: "" });
    expect(order()).toEqual([BENCH_NAME, DIPS_NAME, "Rozciąganie bioder"]);
    expect(screen.getByRole("textbox", { name: "czas: Rozciąganie bioder" })).toHaveValue("45 s");
    expect(m.toast).toHaveBeenCalledWith("Dodano „Rozciąganie bioder” do szablonu i do Ćwiczeń");
    // Saving an exercise refreshes the screen data: the unsaved template stays, and the next fresh data starts over
    rerender(<TemplateEditor data={{ ...d }} />);
    expect(order()).toHaveLength(3);
    rerender(<TemplateEditor data={{ ...d }} />);
    expect(order()).toEqual([BENCH_NAME, DIPS_NAME]);
  });

  it("Enter adds the first one on the list; hidden exercises are not listed", async () => {
    const d = editorData(true);
    render(<TemplateEditor data={{ ...d, exercises: [...d.exercises, { ...d.exercises[0], id: "u1", name: "Deska", hidden: true }] }} />);
    await userEvent.type(search(), "deska{Enter}");
    expect(screen.queryAllByRole("dialog")).toHaveLength(0);
    expect(screen.queryAllByRole("row")).toHaveLength(1);
    await userEvent.type(search(), "wykro{Enter}");
    expect(order()).toEqual(["Wykroki"]);
  });

  it("editing a custom exercise changes the name and target in the row", async () => {
    m.saveExercise.mockResolvedValue({ ok: true, id: BENCH_PRESS });
    const d = editorData();
    const t = d.template!;
    const name = "Unoszenie nóg";
    render(
      <TemplateEditor
        data={{ ...d, exercises: d.exercises.map((e) => (e.id === BENCH_PRESS ? { ...e, name } : e)), template: { ...t, items: [{ ...t.items[0], exerciseName: name }] } }}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: `Edytuj ćwiczenie: ${name}` }));
    const dialog = within(screen.getByRole("dialog", { name: "Edytuj ćwiczenie" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Nazwa" }), " w zwisie");
    await userEvent.click(dialog.getByRole("radio", { name: /^Czas/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Zapisz zmiany" }));
    expect(m.saveExercise).toHaveBeenCalledWith(expect.objectContaining({ id: BENCH_PRESS, name: "Unoszenie nóg w zwisie", kind: "dur", restS: 120 }));
    expect(screen.getByRole("textbox", { name: "czas: Unoszenie nóg w zwisie" })).toHaveValue("45 s");
  });

  it("opened from the plan dialog returns to it with the new template", async () => {
    render(<TemplateEditor data={editorData(true)} plan="plan=2026-11-20&od=18%3A00&szablon=pusty" />);
    expect(screen.getByRole("link", { name: "Anuluj" })).toHaveAttribute("href", "/sport?plan=2026-11-20&od=18%3A00&szablon=pusty");
    await userEvent.type(screen.getByRole("textbox", { name: "Nazwa szablonu" }), "Nogi");
    await userEvent.type(search(), "wykro{Enter}");
    await userEvent.click(saveButton());
    expect(m.push).toHaveBeenCalledWith(`/sport?plan=2026-11-20&od=18%3A00&szablon=${TEMPLATE_PUSH}`);
  });

  it("a click adds an exercise from the library, and an added one leaves the list", async () => {
    render(<TemplateEditor data={editorData(true)} />);
    await userEvent.type(search(), "hip thrust");
    await userEvent.click(screen.getByRole("button", { name: /^Hip thrust/ }));
    expect(order()).toEqual(["Hip thrust"]);
    expect(screen.queryByRole("button", { name: /^Hip thrust/ })).not.toBeInTheDocument();
  });

  it("the start time shows when days are selected and is saved with the template", async () => {
    render(<TemplateEditor data={editorData()} />);
    // Push has Thursday and 15:00
    expect(screen.getByRole("button", { name: "Godzina startu" })).toHaveTextContent("15:00");
    await userEvent.click(screen.getByRole("button", { name: "Godzina startu" }));
    await userEvent.click(await screen.findByRole("button", { name: "18" }));
    await userEvent.click(await screen.findByRole("button", { name: ":30" }));
    await userEvent.click(saveButton());
    expect(m.saveTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ id: TEMPLATE_PUSH, weekdays: [4], startTime: "18:30" }),
    );
    // Without days the field is missing
    await userEvent.click(screen.getByRole("button", { name: "czwartek" }));
    expect(screen.queryByRole("button", { name: "Godzina startu" })).not.toBeInTheDocument();
  });

  it("saving a new template: data, toast and back to the list", async () => {
    render(<TemplateEditor data={editorData(true)} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Nazwa szablonu" }), " Nogi ");
    await userEvent.click(screen.getByRole("button", { name: "niedziela" }));
    await userEvent.click(screen.getByRole("button", { name: "poniedziałek" }));
    await userEvent.type(search(), "hip thrust");
    await userEvent.click(screen.getByRole("button", { name: /^Hip thrust/ }));
    const rest = screen.getByRole("textbox", { name: "Przerwa: Hip thrust" });
    await userEvent.clear(rest);
    await userEvent.type(rest, "1:45");
    await userEvent.click(saveButton());
    expect(m.saveTemplate).toHaveBeenCalledWith({
      name: "Nogi",
      weekdays: [1, 7],
      startTime: "17:00",
      items: [{ exerciseName: "Hip thrust", setsCount: 3, repsText: "8–10", restS: 105 }],
    });
    expect(m.toast).toHaveBeenCalledWith("Dodano szablon „Nogi”");
    expect(m.push).toHaveBeenCalledWith("/sport/szablony");
  });

  it("sets change within 1–10, and exercises can be moved and removed", async () => {
    render(<TemplateEditor data={editorData()} />);
    const fewer = screen.getByRole("button", { name: `Mniej serii: ${BENCH_NAME}` });
    for (let i = 0; i < 6; i++) await userEvent.click(fewer);
    expect(screen.getByTestId(`sets-${BENCH_NAME}`)).toHaveTextContent("1");
    const more = screen.getByRole("button", { name: `Więcej serii: ${BENCH_NAME}` });
    for (let i = 0; i < 12; i++) await userEvent.click(more);
    expect(screen.getByTestId(`sets-${BENCH_NAME}`)).toHaveTextContent("10");

    expect(order()).toEqual([BENCH_NAME, DIPS_NAME]);
    expect(screen.getByRole("button", { name: `Wyżej: ${BENCH_NAME}` })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: `Wyżej: ${DIPS_NAME}` }));
    expect(order()).toEqual([DIPS_NAME, BENCH_NAME]);
    await userEvent.click(screen.getByRole("button", { name: `Niżej: ${DIPS_NAME}` }));
    expect(order()).toEqual([BENCH_NAME, DIPS_NAME]);
    await userEvent.click(screen.getByRole("button", { name: `Usuń: ${BENCH_NAME}` }));
    expect(order()).toEqual([DIPS_NAME]);
  });

  it("saving changes: id, order and rests in seconds; a bad rest blocks saving", async () => {
    render(<TemplateEditor data={editorData()} />);
    await userEvent.click(screen.getByRole("button", { name: `Wyżej: ${DIPS_NAME}` }));
    const rest = screen.getByRole("textbox", { name: `Przerwa: ${BENCH_NAME}` });
    await userEvent.clear(rest);
    await userEvent.type(rest, "2");
    await userEvent.click(saveButton());
    expect(screen.getByText("Przerwa w formacie m:ss, np. 2:00.")).toBeInTheDocument();
    expect(m.saveTemplate).not.toHaveBeenCalled();

    await userEvent.clear(rest);
    await userEvent.type(rest, "2:30");
    await userEvent.click(saveButton());
    expect(m.saveTemplate).toHaveBeenCalledWith({
      id: TEMPLATE_PUSH,
      name: "Push",
      weekdays: [4],
      startTime: "15:00",
      items: [
        { exerciseName: DIPS_NAME, setsCount: 3, repsText: "8–10", restS: 90 },
        { exerciseName: BENCH_NAME, setsCount: 4, repsText: "5", restS: 150 },
      ],
    });
    expect(m.toast).toHaveBeenCalledWith("Zapisano szablon „Push”");
  });

  it("a server error stays on the screen, and the plan limit opens the limit dialog", async () => {
    m.saveTemplate.mockResolvedValue({ ok: false, message: "Masz już 3 z 3 szablonów", limit: "templates" });
    render(<TemplateEditor data={editorData()} />);
    await userEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Masz już 3 z 3 szablonów");
    expect(m.showLimit).toHaveBeenCalled();
    expect(m.push).not.toHaveBeenCalled();
  });

  it("\"Usuń szablon\" goes to the list with `?usun=`, without a server call", async () => {
    render(<TemplateEditor data={editorData()} />);
    await userEvent.click(screen.getByRole("button", { name: "Usuń szablon" }));
    expect(m.push).toHaveBeenCalledWith(`/sport/szablony?usun=${TEMPLATE_PUSH}`);
    expect(m.deleteTemplate).not.toHaveBeenCalled();
  });

  it("a new template has no \"Usuń szablon\", and \"Anuluj\" returns to the list", () => {
    render(<TemplateEditor data={editorData(true)} />);
    expect(screen.queryByRole("button", { name: "Usuń szablon" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "Anuluj" })).toHaveAttribute("href", "/sport/szablony");
  });
});
