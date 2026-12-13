import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { toast } from "sonner";
import { beforeEach, expect, it, vi } from "vitest";

const { router, vault } = vi.hoisted(() => ({ router: { refresh: vi.fn() }, vault: { status: "" } }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/features/vault/vault-provider", () => ({ useVault: () => ({ ...vault }) }));

import { Toaster } from "@/components/ui/sonner";
import { useEntryToast } from "./use-entry-toast";

// Prawdziwy sonner: sprawdzamy to, co widać w komunikatach
let pokaz: ReturnType<typeof useEntryToast>;
function Ekran() {
  const komunikat = useEntryToast();
  return <button onClick={() => (pokaz = komunikat)}>weź</button>;
}
const drzewo = (mode: "visible" | "hidden" = "visible") => (
  <>
    <Toaster />
    <Activity mode={mode}>
      <Ekran />
    </Activity>
  </>
);
function start() {
  const { rerender } = render(drzewo());
  fireEvent.click(screen.getByText("weź"));
  return {
    zablokuj: () => {
      vault.status = "zablokowany";
      rerender(drzewo());
    },
    ukryj: () => rerender(drzewo("hidden")),
  };
}
const usunieto = (cofnij: () => Promise<{ ok: true }>) => act(async () => pokaz("Usunięto „GitHub” z sejfu", "Usunięto wpis z sejfu", cofnij));

beforeEach(async () => {
  vault.status = "odblokowany";
  router.refresh.mockClear();
});

it.each(["zablokuj", "ukryj"] as const)("%s: nazwa wpisu znika z komunikatu, a „Cofnij” działa", async (co) => {
  const ekran = start();
  const cofnij = vi.fn(async () => ({ ok: true as const }));
  await usunieto(cofnij);
  expect(await screen.findByText("Usunięto „GitHub” z sejfu")).toBeInTheDocument();
  ekran[co]();
  expect(await screen.findByText("Usunięto wpis z sejfu")).toBeInTheDocument();
  expect(document.body.textContent).not.toContain("GitHub");
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Cofnij" })));
  expect(cofnij).toHaveBeenCalledTimes(1);
  expect(router.refresh).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByText("Usunięto wpis z sejfu")).not.toBeInTheDocument());
});

it("komunikat bez „Cofnij” po blokadzie od razu traci nazwę i się zamyka", async () => {
  const ekran = start();
  await act(async () => pokaz("Skopiowano hasło do GitHub", "Skopiowano"));
  expect(await screen.findByText("Skopiowano hasło do GitHub")).toBeInTheDocument();
  ekran.zablokuj();
  await waitFor(() => expect(document.body.textContent).not.toContain("GitHub"));
  await waitFor(() => expect(screen.queryByText("Skopiowano")).not.toBeInTheDocument());
});

it("zapis skończony po blokadzie od początku nie podaje nazwy", async () => {
  start().zablokuj();
  await usunieto(async () => ({ ok: true }));
  expect(await screen.findByText("Usunięto wpis z sejfu")).toBeInTheDocument();
  expect(document.body.textContent).not.toContain("GitHub");
});

it("zamknięty wcześniej komunikat nie wraca przy blokadzie", async () => {
  const ekran = start();
  await usunieto(async () => ({ ok: true }));
  await screen.findByText("Usunięto „GitHub” z sejfu");
  act(() => void toast.dismiss());
  await waitFor(() => expect(screen.queryByText("Usunięto „GitHub” z sejfu")).not.toBeInTheDocument());
  ekran.zablokuj();
  await act(() => new Promise((r) => setTimeout(r, 50)));
  expect(screen.queryByText("Usunięto wpis z sejfu")).not.toBeInTheDocument();
});
