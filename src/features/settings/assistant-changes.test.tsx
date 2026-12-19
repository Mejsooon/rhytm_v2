import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const changes = vi.hoisted(() => ({ listChanges: vi.fn(), undoChange: vi.fn(), redoChange: vi.fn(), refreshChange: vi.fn() }));
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("@/features/assistant/changes/change-actions", () => ({ applyChange: vi.fn(), declineChange: vi.fn(), chooseChange: vi.fn(), ...changes }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import type { ChangeView } from "@/features/assistant/changes/change-store";
import { RecentChanges } from "./assistant-changes";

const view = (id: string, name: string, o: Partial<ChangeView> = {}): ChangeView => ({
  id, kind: "request", state: "applied", text: "", note: null, chosen: null, messageId: null, createdAt: "2026-11-17T15:24:00Z", appliedAt: "2026-11-17T15:24:00Z", canUndo: true, isExpired: false,
  card: { type: "change", modules: ["calendar"], title: "Termin zmieniony", openTitle: "", rows: [[name, "czw. 7:00", "jutro 7:30"]], link: { href: "/", label: "" } },
  ...o,
});
const show = (list: ChangeView[]) => render(<RecentChanges changes={list} clock={{ timezone: "Europe/Warsaw", today: "2026-11-17", clock: "24" }} />);
const undone = { state: "undone", canUndo: false } as const;

beforeEach(() => void vi.resetAllMocks());

it("tells what, when and whose idea it was; older words name their day", () => {
  show([view("a", "Bieg"), view("b", "Siłownia", { kind: "proposal", createdAt: "2026-11-16T10:00:00Z", appliedAt: "2026-11-16T10:00:00Z" })]);
  expect(screen.getByText("2 zmiany")).toBeInTheDocument();
  expect(screen.getByRole("group", { name: "Termin zmieniony · Bieg: czw. 7:00 → jutro 7:30" })).toHaveTextContent("dziś, 16:24 · na Twoją prośbę");
  expect(screen.getByRole("group", { name: "Termin zmieniony · Siłownia: czw. 7:00 → wt. 17.11 7:30" })).toHaveTextContent("pon. 16.11 · propozycja, zastosowana przez Ciebie");
});

it("undoes one change and brings it back; a conflict asks first", async () => {
  const run = view("a", "Bieg");
  show([run, view("b", "Siłownia")]);
  const row = within(screen.getByRole("group", { name: /Bieg/ }));
  changes.undoChange.mockResolvedValueOnce({ ok: false, message: "Blok ma inną nazwę.", conflict: "x", change: run });
  await userEvent.click(row.getByRole("button", { name: /^Cofnij: .*Bieg/ }));
  expect(row.getByRole("alert")).toHaveTextContent("Blok ma inną nazwę.");
  changes.undoChange.mockResolvedValueOnce({ ok: true, change: { ...run, ...undone } });
  await userEvent.click(row.getByRole("button", { name: "Cofnij mimo to" }));
  expect(changes.undoChange).toHaveBeenLastCalledWith("a", { force: true });
  expect(screen.getByRole("group", { name: /Bieg/ })).toHaveTextContent("cofnięte · wróciło jak było");
  expect(screen.getByRole("group", { name: /Bieg/ })).toHaveFocus();
  expect(screen.getByRole("group", { name: /Siłownia/ })).toHaveTextContent("na Twoją prośbę");
  changes.redoChange.mockResolvedValueOnce({ ok: true, change: run });
  await userEvent.click(row.getByRole("button", { name: /^Przywróć: .*Bieg/ }));
  expect(row.getByRole("button", { name: /^Cofnij: .*Bieg/ })).toBeEnabled();
});

it("shows what another window did after the focus comes back", async () => {
  show([view("a", "Bieg")]);
  changes.listChanges.mockResolvedValue({ ok: true, changes: [view("a", "Bieg", undone)] });
  await act(async () => void window.dispatchEvent(new Event("focus")));
  expect(screen.getByRole("group")).toHaveTextContent("cofnięte");
});

it("an empty list says so", () => {
  show([]);
  expect(screen.getByText("Brak zmian")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});
