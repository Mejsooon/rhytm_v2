import { describe, expect, it, vi } from "vitest";

const redirect = vi.fn();
vi.mock("next/navigation", () => ({ redirect: (cel: string) => redirect(cel) }));

import Page from "./page";

describe("/ustawienia/pomoc", () => {
  it("przekierowuje na /dzis", () => {
    Page();
    expect(redirect).toHaveBeenCalledWith("/dzis");
  });
});
