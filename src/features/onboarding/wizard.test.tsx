import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

const save = vi.hoisted(() => vi.fn());
vi.mock("./actions", () => ({ saveOnboardingStep: save }));
vi.mock("@/features/auth/actions", () => ({ signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => null }));

import type { OnboardingDraft, Step } from "./model";
import { OnboardingWizard } from "./wizard";

const user = userEvent.setup({ pointerEventsCheck: 0 });
const EMPTY: OnboardingDraft = { name: "", goals: [], sports: [], blocks: [], habit: "", when: null, frequency: "daily" };
const show = (step: Step = 1, draft: Partial<OnboardingDraft> = {}, free = true) =>
  render(<OnboardingWizard step={step} reached={step} today="2026-12-16" nowMin={480} free={free} initialDraft={{ ...EMPTY, ...draft }} />);
const nextButton = () => screen.getByRole("button", { name: /^Dalej/ });
// The preview has the same names, so the search stays inside the wizard
const wizard = () => within(screen.getByRole("main"));

beforeEach(() => {
  vi.clearAllMocks();
  save.mockResolvedValue({ ok: true });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 8, 0));
});

test("step 1: \"Dalej\" without a name and a goal says what is missing; then saves in the background", async () => {
  show();
  await user.click(nextButton());
  expect(screen.getByRole("alert")).toHaveTextContent("Wpisz imię");
  expect(save).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText("Mów mi"), "Mejson");
  await user.click(screen.getByRole("checkbox", { name: "Regularnie trenować" }));
  await user.click(screen.getByRole("button", { name: "Joga" }));
  await user.click(nextButton());
  expect(screen.getByRole("heading", { name: "Ułóż swój dzień" })).toBeInTheDocument();
  await waitFor(() => expect(save).toHaveBeenCalledWith(1, expect.objectContaining({ display_name: "Mejson", goals: ["train"], sports: ["Joga"] })));
});

test("Free: a fourth module does not get checked, but training and sleep still do; no limit on Pro", async () => {
  const { unmount } = show(1, { goals: ["learn", "proj", "money"] });
  const food = () => screen.getByRole("checkbox", { name: "Jeść lepiej" });
  await user.click(food());
  expect(food()).toHaveAttribute("aria-checked", "false");
  expect(screen.getByRole("status")).toHaveTextContent("Plan Free ma 3 moduły");
  await user.click(screen.getByRole("checkbox", { name: "Lepiej spać" }));
  expect(screen.getByRole("checkbox", { name: "Lepiej spać" })).toHaveAttribute("aria-checked", "true");
  unmount();
  show(1, { goals: ["learn", "proj", "money"] }, false);
  await user.click(food());
  expect(food()).toHaveAttribute("aria-checked", "true");
});

test("step 2: a click inserts a block, the keyboard moves and removes it, \"Dalej\" needs two", async () => {
  show(2, { goals: ["train"] });
  await user.click(wizard().getByRole("button", { name: /Spacer/ }));
  await user.click(nextButton());
  expect(screen.getByRole("heading", { name: "Ułóż swój dzień" })).toBeInTheDocument();
  await user.type(screen.getByLabelText("Własny blok: godzina i nazwa"), "12:00 obiad{Enter}");
  const lunch = wizard().getByRole("group", { name: /^Obiad, 12:00–13:00/ });
  fireEvent.keyDown(lunch, { key: "ArrowDown" });
  expect(wizard().getByRole("group", { name: /^Obiad, 12:15–13:15/ })).toBeInTheDocument();
  await user.click(nextButton());
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(2, {
      date: "2026-12-16",
      blocks: [
        { title: "Obiad", category: "Dom", start: 735, end: 795 },
        { title: "Spacer", category: "Zdrowie", start: 1020, end: 1050 },
      ],
    }),
  );
});

test("in the evening step 2 plans tomorrow", async () => {
  vi.setSystemTime(new Date(2026, 11, 16, 21, 40));
  show(2, { goals: ["train"] });
  expect(await screen.findByRole("heading", { name: "Ułóż swoje jutro" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Pomiń na razie" }));
  await waitFor(() => expect(save).toHaveBeenCalledWith(2, { date: "2026-12-17", blocks: [] }));
});

test("step 3: a sentence from the choices, and the block's end time is saved", async () => {
  show(3, { goals: ["learn"], blocks: [{ id: "a", title: "Siłownia", category: "Sport", start: 1080, end: 1140 }] });
  await user.click(screen.getByRole("radio", { name: "Czytanie 20 min" }));
  await user.click(screen.getByRole("button", { name: /^Zacznij dzień/ }));
  expect(screen.getByRole("status")).toHaveTextContent("Wybierz, kiedy");
  await user.click(screen.getByRole("radio", { name: "po: Siłownia" }));
  expect(screen.getByText("Codziennie zaraz po bloku „Siłownia”: Czytanie 20 min.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /^Zacznij dzień/ }));
  await waitFor(() => expect(save).toHaveBeenCalledWith(3, { habit: { name: "Czytanie 20 min", time: 1140, frequency: "daily" } }));
});

test("a failed background save returns to the step that was not saved", async () => {
  save.mockResolvedValue({ ok: false, message: "Nie zapisano" });
  show(1, { name: "A", goals: ["sleep"] });
  await act(async () => fireEvent.click(nextButton()));
  expect(await screen.findByRole("alert")).toHaveTextContent("Nie zapisano");
  expect(screen.getByRole("heading", { name: "Co chcesz ogarnąć?" })).toBeInTheDocument();
});

test("a day planned before 20:00 stays today after a refresh in the evening", async () => {
  vi.setSystemTime(new Date(2026, 11, 16, 21, 0));
  const blocks = [1, 2].map((i) => ({ id: String(i), title: `B${i}`, category: "Dom" as const, start: 1200 + i * 60, end: 1230 + i * 60 }));
  render(<OnboardingWizard step={2} reached={2} today="2026-12-16" nowMin={1260} savedDay="2026-12-16" free initialDraft={{ ...EMPTY, goals: ["sleep"], blocks }} />);
  expect(screen.getByRole("heading", { name: "Ułóż swój dzień" })).toBeInTheDocument();
  await user.click(nextButton());
  await waitFor(() => expect(save).toHaveBeenCalledWith(2, expect.objectContaining({ date: "2026-12-16" })));
});

test("a redirect from the action is not a save error", async () => {
  save.mockRejectedValue(Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/dzis;307;" }));
  show(3, { habit: "Woda 2 l", when: "rano" });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /^Zacznij dzień/ })));
  expect(save).toHaveBeenCalled();
  expect(screen.queryByRole("alert")).toBeNull();
});
