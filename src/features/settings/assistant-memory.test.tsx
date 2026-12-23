import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ editMemory: vi.fn(), forgetMemory: vi.fn(), forgetMemories: vi.fn(), restoreMemories: vi.fn() }));
const nav = vi.hoisted(() => ({ refresh: vi.fn(), path: "" }));
vi.mock("@/features/assistant/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: nav.refresh }), usePathname: () => nav.path }));

import type { MemoryView } from "@/features/assistant/memory/memory-store";
import { AssistantMemory } from "./assistant-memory";

const view = (id: string, text: string, createdAt: string, o: Partial<MemoryView> = {}): MemoryView => ({ id, text, messageId: null, conversationId: "c", conversationTitle: "Drony", createdAt, ...o });
const DOG = view("a", "Ma psa", "2026-11-13T10:00:00Z", { conversationId: null, conversationTitle: null });
const CODE = view("b", "W środy pracuje", "2026-11-17T10:00:00Z");
const card = (memories: MemoryView[], o: { isOn?: boolean; hasConsent?: boolean } = {}) => <AssistantMemory memories={memories} isOn hasConsent clock={{ timezone: "Europe/Warsaw", today: "2026-11-17" }} {...o} />;
const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => userEvent.click(button(name));
const field = () => screen.getByRole("textbox", { name: "Popraw zapamiętaną rzecz" });

beforeEach(() => {
  vi.resetAllMocks();
  nav.path = "/ustawienia/asystent";
  for (const action of Object.values(actions)) action.mockResolvedValue({ ok: true });
});

it("tells where each thing comes from, the newest first", () => {
  render(card([DOG, CODE]));
  expect(screen.getByText("2 rzeczy")).toBeInTheDocument();
  expect(screen.getByText("z rozmowy „Drony” · dziś")).toBeInTheDocument();
  expect(screen.getByText("z usuniętej rozmowy · pt. 13.11")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /^Popraw/ }).map((b) => b.getAttribute("aria-label"))).toEqual(["Popraw: W środy pracuje", "Popraw: Ma psa"]);
});

it("corrects with Enter, and Escape leaves it as it was", async () => {
  render(card([DOG]));
  await press("Popraw: Ma psa");
  expect(field()).toHaveFocus();
  await userEvent.type(field(), " i kota{Escape}");
  expect(actions.editMemory).not.toHaveBeenCalled();
  await press("Popraw: Ma psa");
  await userEvent.type(field(), " i kota{Enter}");
  expect(actions.editMemory).toHaveBeenCalledExactlyOnceWith("a", "Ma psa i kota");
  expect(await screen.findByText("Ma psa i kota")).toBeInTheDocument();
  await vi.waitFor(() => expect(button("Popraw: Ma psa i kota")).toHaveFocus());
});

it("a failed correction keeps what was typed", async () => {
  actions.editMemory.mockResolvedValue({ ok: false, message: "Nie udało się." });
  render(card([DOG]));
  await press("Popraw: Ma psa");
  await userEvent.type(field(), " i kota{Enter}");
  expect(field()).toHaveValue("Ma psa i kota");
  expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się.");
  await press("Anuluj");
  expect(screen.getByText("Ma psa")).toBeInTheDocument();
});

it("forgets at once, keeps the row while in Settings, and puts the same thing back", async () => {
  const { rerender } = render(card([DOG, CODE]));
  await press("Zapomnij: Ma psa");
  expect(actions.forgetMemory).toHaveBeenCalledExactlyOnceWith("a");
  // The page without it, and another tab of Settings
  nav.path = "/ustawienia/ogolne";
  rerender(card([CODE]));
  expect(screen.getByText("zapomniane · możesz cofnąć do wyjścia z Ustawień")).toBeInTheDocument();
  expect(screen.getByText("1 rzecz")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Popraw: Ma psa" })).toBeNull();
  await press("Cofnij: Ma psa");
  expect(actions.restoreMemories).toHaveBeenCalledExactlyOnceWith([DOG]);
  expect(button("Zapomnij: Ma psa")).toHaveFocus();
  expect(screen.getByText("2 rzeczy")).toBeInTheDocument();
});

it("leaving Settings ends the undo", async () => {
  const { rerender } = render(card([DOG]));
  await press("Zapomnij: Ma psa");
  nav.path = "/dzis";
  rerender(card([]));
  nav.path = "/ustawienia/asystent";
  rerender(card([]));
  expect(screen.queryByText("Ma psa")).toBeNull();
  expect(screen.getByText("nic nie pamiętam")).toBeInTheDocument();
});

it("forgets everything and brings everything back", async () => {
  render(card([DOG, CODE]));
  await press("Zapomnij wszystko");
  expect(actions.forgetMemories).toHaveBeenCalledExactlyOnceWith(["b", "a"]);
  expect(screen.getAllByRole("button", { name: /^Cofnij/ })).toHaveLength(2);
  await press("Przywróć wszystko");
  expect(actions.restoreMemories).toHaveBeenCalledExactlyOnceWith([CODE, DOG]);
  expect(screen.getAllByRole("button", { name: /^Zapomnij: / })).toHaveLength(2);
});

it("a failed save goes back and says so", async () => {
  actions.forgetMemory.mockRejectedValueOnce(new Error("offline"));
  actions.restoreMemories.mockResolvedValue({ ok: false, message: "Pamięć mieści 50 rzeczy." });
  render(card([DOG]));
  await press("Zapomnij: Ma psa");
  expect(button("Zapomnij: Ma psa")).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się zapisać. Spróbuj ponownie.");
  await press("Zapomnij: Ma psa");
  await press("Cofnij: Ma psa");
  expect(button("Cofnij: Ma psa")).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("Pamięć mieści 50 rzeczy.");
});

it("a quick undo is not lost when the forgetting before it ends later", async () => {
  let reply!: (r: unknown) => void;
  actions.forgetMemory.mockReturnValue(new Promise((resolve) => (reply = resolve)));
  render(card([DOG]));
  await press("Zapomnij: Ma psa");
  await press("Cofnij: Ma psa");
  await act(async () => reply({ ok: true }));
  expect(button("Zapomnij: Ma psa")).toBeInTheDocument();
});

it("switched off or without a consent it is not used, but can still be forgotten", async () => {
  const { rerender } = render(card([DOG], { isOn: false }));
  expect(screen.getByText(/asystent z nich nie korzysta\. Włączysz ją wyżej/)).toBeInTheDocument();
  rerender(card([DOG], { isOn: false, hasConsent: false }));
  expect(screen.getByText(/potrzebuje Twojej zgody/)).toBeInTheDocument();
  await press("Zapomnij: Ma psa");
  expect(actions.forgetMemory).toHaveBeenCalledOnce();
});
