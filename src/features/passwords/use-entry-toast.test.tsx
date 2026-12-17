import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { toast } from "sonner";
import { beforeEach, expect, it, vi } from "vitest";

const { router, vault } = vi.hoisted(() => ({ router: { refresh: vi.fn() }, vault: { status: "" } }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/features/vault/vault-provider", () => ({ useVault: () => ({ ...vault }) }));

import { Toaster } from "@/components/ui/sonner";
import { useEntryToast } from "./use-entry-toast";

// The real sonner: the test checks what is visible in the messages
let show: ReturnType<typeof useEntryToast>;
function Harness() {
  const message = useEntryToast();
  return <button onClick={() => (show = message)}>weź</button>;
}
const tree = (mode: "visible" | "hidden" = "visible") => (
  <>
    <Toaster />
    <Activity mode={mode}>
      <Harness />
    </Activity>
  </>
);
function start() {
  const { rerender } = render(tree());
  fireEvent.click(screen.getByText("weź"));
  return {
    lock: () => {
      vault.status = "locked";
      rerender(tree());
    },
    hide: () => rerender(tree("hidden")),
  };
}
const deleted = (undo: () => Promise<{ ok: true }>) => act(async () => show("Usunięto „GitHub” z sejfu", "Usunięto wpis z sejfu", undo));

beforeEach(async () => {
  vault.status = "unlocked";
  router.refresh.mockClear();
});

it.each(["lock", "hide"] as const)("%s: the entry name disappears from the message, and \"Cofnij\" works", async (action) => {
  const tree = start();
  const undo = vi.fn(async () => ({ ok: true as const }));
  await deleted(undo);
  expect(await screen.findByText("Usunięto „GitHub” z sejfu")).toBeInTheDocument();
  tree[action]();
  expect(await screen.findByText("Usunięto wpis z sejfu")).toBeInTheDocument();
  expect(document.body.textContent).not.toContain("GitHub");
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Cofnij" })));
  expect(undo).toHaveBeenCalledTimes(1);
  expect(router.refresh).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByText("Usunięto wpis z sejfu")).not.toBeInTheDocument());
});

it("a message without \"Cofnij\" loses the name at once after a lock and closes", async () => {
  const tree = start();
  await act(async () => show("Skopiowano hasło do GitHub", "Skopiowano"));
  expect(await screen.findByText("Skopiowano hasło do GitHub")).toBeInTheDocument();
  tree.lock();
  await waitFor(() => expect(document.body.textContent).not.toContain("GitHub"));
  await waitFor(() => expect(screen.queryByText("Skopiowano")).not.toBeInTheDocument());
});

it("a save finished after a lock does not give the name from the start", async () => {
  start().lock();
  await deleted(async () => ({ ok: true }));
  expect(await screen.findByText("Usunięto wpis z sejfu")).toBeInTheDocument();
  expect(document.body.textContent).not.toContain("GitHub");
});

it("a message closed earlier does not return on a lock", async () => {
  const tree = start();
  await deleted(async () => ({ ok: true }));
  await screen.findByText("Usunięto „GitHub” z sejfu");
  act(() => void toast.dismiss());
  await waitFor(() => expect(screen.queryByText("Usunięto „GitHub” z sejfu")).not.toBeInTheDocument());
  tree.lock();
  await act(() => new Promise((r) => setTimeout(r, 50)));
  expect(screen.queryByText("Usunięto wpis z sejfu")).not.toBeInTheDocument();
});
