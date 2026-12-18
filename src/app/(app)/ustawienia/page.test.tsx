import { describe, expect, it, vi } from "vitest";

const redirect = vi.fn();
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));

import Page from "./page";

describe("/ustawienia", () => {
  it("redirects to /ustawienia/ogolne", () => {
    Page();
    expect(redirect).toHaveBeenCalledWith("/ustawienia/ogolne");
  });
});
