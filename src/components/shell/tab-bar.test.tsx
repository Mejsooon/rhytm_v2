import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let sciezka = "/dzis";
vi.mock("next/navigation", () => ({ usePathname: () => sciezka }));

import { TabBar } from "./tab-bar";

describe("TabBar", () => {
  beforeEach(() => {
    sciezka = "/dzis";
  });

  it("ma 5 pozycji w kolejności Dziś, Kalendarz, Sport, Nawyki, Więcej (MNTabBar)", () => {
    render(<TabBar />);
    const linki = screen.getAllByRole("link");
    expect(linki.map((l) => l.textContent)).toEqual(["Dziś", "Kalendarz", "Sport", "Nawyki", "Więcej"]);
    expect(screen.getByRole("link", { name: "Więcej" })).toHaveAttribute("href", "/wiecej");
  });

  it("„Więcej” jest aktywne na /wiecej, /hasla, /subskrypcje, /strony/*, /ustawienia*", () => {
    for (const s of ["/wiecej", "/wiecej/moduly", "/hasla", "/subskrypcje", "/strony/abc", "/ustawienia", "/ustawienia/kosz"]) {
      sciezka = s;
      const { unmount } = render(<TabBar />);
      expect(screen.getByRole("link", { name: "Więcej" })).toHaveAttribute("aria-current", "page");
      expect(screen.getAllByRole("link").filter((l) => l.hasAttribute("aria-current"))).toHaveLength(1);
      unmount();
    }
    // Sam prefiks bez ukośnika nie łapie innych tras
    sciezka = "/haslaxyz";
    render(<TabBar />);
    expect(screen.getByRole("link", { name: "Więcej" })).not.toHaveAttribute("aria-current");
  });

  it("wysokość z --tabbar-h (56 px + max(8 px, safe-area)) i boczne wcięcia ekranu", () => {
    render(<TabBar />);
    const pasek = screen.getByRole("navigation", { name: "Główne sekcje" });
    expect(pasek.className).toContain("h-(--tabbar-h)");
    expect(pasek.className).toContain("pb-[max(8px,env(safe-area-inset-bottom))]");
    expect(pasek.className).toContain("pl-[max(8px,env(safe-area-inset-left))]");
    expect(pasek.className).toContain("pr-[max(8px,env(safe-area-inset-right))]");
  });

  it("wygląd według MNTabBar: aktywna ikona na limonkowym tle 52×30, ikony 22 px", () => {
    sciezka = "/sport";
    render(<TabBar />);
    const pasek = screen.getByRole("navigation", { name: "Główne sekcje" });
    expect(pasek).toHaveClass("bg-white/94", "backdrop-blur-[12px]", "border-black/7");
    const aktywna = screen.getByRole("link", { name: "Sport" });
    expect(aktywna).toHaveClass("font-semibold", "text-foreground");
    expect(aktywna.querySelector("i")).toHaveClass("h-[30px]", "w-[52px]", "rounded-full", "bg-lime");
    const nieaktywna = screen.getByRole("link", { name: "Dziś" });
    expect(nieaktywna).toHaveClass("font-medium", "text-[#71717a]");
    expect(nieaktywna.querySelector("i")).not.toHaveClass("bg-lime");
    const ikona = aktywna.querySelector("svg")!;
    expect(ikona).toHaveAttribute("width", "22");
  });
});
