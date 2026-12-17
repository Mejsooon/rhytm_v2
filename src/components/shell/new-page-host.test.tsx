import { act, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { createBlankPage, push, toast } = vi.hoisted(() => ({ createBlankPage: vi.fn(), push: vi.fn(), toast: { error: vi.fn() } }));
vi.mock("@/features/pages/doc-actions", () => ({ createBlankPage }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast }));

import { NewPageHost } from "./new-page-host";

const newPage = () => act(async () => void window.dispatchEvent(new Event("rhytm:new-page")));
beforeEach(() => vi.clearAllMocks());

it("creates one page despite a double click and opens it", async () => {
  let done!: (result: unknown) => void;
  createBlankPage.mockReturnValue(new Promise((r) => (done = r)));
  render(<NewPageHost />);
  await newPage();
  await newPage();
  expect(createBlankPage).toHaveBeenCalledTimes(1);
  await act(async () => done({ ok: true, id: "p1" }));
  expect(push).toHaveBeenCalledExactlyOnceWith("/strony/p1?nowa=1");
});

it("shows an error as a toast, and the next click tries again", async () => {
  createBlankPage.mockRejectedValueOnce(new Error("sieć")).mockResolvedValueOnce({ ok: true, id: "p2" });
  render(<NewPageHost />);
  await newPage();
  expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  expect(push).not.toHaveBeenCalled();
  await newPage();
  expect(push).toHaveBeenCalledWith("/strony/p2?nowa=1");
});
