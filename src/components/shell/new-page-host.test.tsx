import { act, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { createBlankPage, push, toast } = vi.hoisted(() => ({ createBlankPage: vi.fn(), push: vi.fn(), toast: { error: vi.fn() } }));
vi.mock("@/features/pages/doc-actions", () => ({ createBlankPage }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast }));

import { NewPageHost } from "./new-page-host";

const nowaStrona = () => act(async () => void window.dispatchEvent(new Event("rhytm:nowa-strona")));
beforeEach(() => vi.clearAllMocks());

it("zakłada jedną stronę mimo podwójnego kliknięcia i na nią przechodzi", async () => {
  let gotowe!: (w: unknown) => void;
  createBlankPage.mockReturnValue(new Promise((r) => (gotowe = r)));
  render(<NewPageHost />);
  await nowaStrona();
  await nowaStrona();
  expect(createBlankPage).toHaveBeenCalledTimes(1);
  await act(async () => gotowe({ ok: true, id: "p1" }));
  expect(push).toHaveBeenCalledExactlyOnceWith("/strony/p1?nowa=1");
});

it("błąd pokazuje toastem, a następne kliknięcie próbuje znowu", async () => {
  createBlankPage.mockRejectedValueOnce(new Error("sieć")).mockResolvedValueOnce({ ok: true, id: "p2" });
  render(<NewPageHost />);
  await nowaStrona();
  expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  expect(push).not.toHaveBeenCalled();
  await nowaStrona();
  expect(push).toHaveBeenCalledWith("/strony/p2?nowa=1");
});
