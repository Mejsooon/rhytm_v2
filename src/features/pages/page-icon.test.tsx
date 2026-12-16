import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { signFiles } = vi.hoisted(() => ({ signFiles: vi.fn() }));
vi.mock("./sign-files", () => ({ signFiles }));

import { PageIcon } from "./page-icon";
import { ICON_KEYWORDS, IKONY_POLECANE } from "./page-icons";

const UZYTKOWNIK = "a1000000-0000-4000-8000-000000000001";
const plik = (n: number) => `${UZYTKOWNIK}/b1000000-0000-4000-8000-00000000000${n}.png`;

describe("PageIcon", () => {
  beforeEach(() => {
    signFiles.mockReset();
    signFiles.mockImplementation(async (_: string, paths: string[]) => Object.fromEntries(paths.map((p) => [p, `https://x.test/${p}`])));
  });

  it("brak ikony i nieznany zapis to dokument; `empty` zastępuje go innym elementem albo niczym", () => {
    const { container, rerender } = render(<PageIcon icon="" />);
    expect(container.querySelector("svg.lucide-file-text")).not.toBeNull();
    rerender(<PageIcon icon="📚" />);
    expect(container.querySelector("svg.lucide-file-text")).not.toBeNull();
    rerender(<PageIcon icon="" empty={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("Lucide w kolorze z zapisu, dawna ikona w najbliższym do koloru strony", () => {
    const { container, rerender } = render(<PageIcon icon="lucide:rocket#2" />);
    expect(container.querySelector("svg.lucide-rocket")).toHaveAttribute("stroke", "#2643a8");
    rerender(<PageIcon icon="lucide:rocket" pageColor="#5b3b8c" />);
    expect(container.querySelector("svg.lucide-rocket")).toHaveAttribute("stroke", "#6d4bb3");
  });

  it("emoji rysuje się jako tekst", () => {
    const { container } = render(<PageIcon icon="emoji:🛒" />);
    expect(container.querySelector("text")).toHaveTextContent("🛒");
  });

  it("własne ikony proszą o adresy jedną paczką, a pamiętanego adresu nie pobierają drugi raz", async () => {
    const { container, unmount } = render(
      <>
        <PageIcon icon={`own:${plik(1)}`} />
        <PageIcon icon={`own:${plik(2)}`} />
        <PageIcon icon={`own:${plik(1)}`} />
      </>,
    );
    await waitFor(() => expect(container.querySelectorAll("img")).toHaveLength(3));
    expect(signFiles).toHaveBeenCalledExactlyOnceWith("page-icons", [plik(1), plik(2)]);
    unmount();
    const drugi = render(<PageIcon icon={`own:${plik(1)}`} />);
    expect(drugi.container.querySelector("img")).toHaveAttribute("src", `https://x.test/${plik(1)}`);
    await new Promise((r) => setTimeout(r, 20));
    expect(signFiles).toHaveBeenCalledTimes(1);
  });

  it("każda nazwa z ICON_KEYWORDS ma wpis w IKONY_POLECANE", () => {
    for (const [nazwa] of ICON_KEYWORDS) expect(IKONY_POLECANE[nazwa], nazwa).toBeDefined();
    expect(Object.keys(IKONY_POLECANE).length).toBe(ICON_KEYWORDS.length);
  });

  it("nazwy z prototypu Object (lucide:constructor, lucide:to-string) renderują się bez błędu", () => {
    for (const icon of ["lucide:constructor", "lucide:to-string", "lucide:has-own-property"]) {
      const { container, unmount } = render(<PageIcon icon={icon} size={16} />);
      expect(container.querySelector("svg")).not.toBeNull();
      unmount();
    }
  });
});
