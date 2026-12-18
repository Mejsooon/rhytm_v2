import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { signFiles } = vi.hoisted(() => ({ signFiles: vi.fn() }));
vi.mock("./sign-files", () => ({ signFiles }));

import { PageIcon } from "./page-icon";
import { ICON_KEYWORDS, RECOMMENDED_ICONS } from "./page-icons";

const USER = "a1000000-0000-4000-8000-000000000001";
const file = (n: number) => `${USER}/b1000000-0000-4000-8000-00000000000${n}.png`;

describe("PageIcon", () => {
  beforeEach(() => {
    signFiles.mockReset();
    signFiles.mockImplementation(async (_: string, paths: string[]) => Object.fromEntries(paths.map((p) => [p, `https://x.test/${p}`])));
  });

  it("no icon or an unknown record is a document; `empty` replaces it with another element or nothing", () => {
    const { container, rerender } = render(<PageIcon icon="" />);
    expect(container.querySelector("svg.lucide-file-text")).not.toBeNull();
    rerender(<PageIcon icon="📚" />);
    expect(container.querySelector("svg.lucide-file-text")).not.toBeNull();
    rerender(<PageIcon icon="" empty={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("Lucide in the recorded color, an old icon in the color closest to the page color", () => {
    const { container, rerender } = render(<PageIcon icon="lucide:rocket#2" />);
    expect(container.querySelector("svg.lucide-rocket")).toHaveAttribute("stroke", "#2643a8");
    rerender(<PageIcon icon="lucide:rocket" pageColor="#5b3b8c" />);
    expect(container.querySelector("svg.lucide-rocket")).toHaveAttribute("stroke", "#6d4bb3");
  });

  it("emoji is drawn as text", () => {
    const { container } = render(<PageIcon icon="emoji:🛒" />);
    expect(container.querySelector("text")).toHaveTextContent("🛒");
  });

  it("own icons ask for their addresses in one batch and do not fetch a remembered one again", async () => {
    const { container, unmount } = render(
      <>
        <PageIcon icon={`own:${file(1)}`} />
        <PageIcon icon={`own:${file(2)}`} />
        <PageIcon icon={`own:${file(1)}`} />
      </>,
    );
    await waitFor(() => expect(container.querySelectorAll("img")).toHaveLength(3));
    expect(signFiles).toHaveBeenCalledExactlyOnceWith("page-icons", [file(1), file(2)]);
    unmount();
    const second = render(<PageIcon icon={`own:${file(1)}`} />);
    expect(second.container.querySelector("img")).toHaveAttribute("src", `https://x.test/${file(1)}`);
    await new Promise((r) => setTimeout(r, 20));
    expect(signFiles).toHaveBeenCalledTimes(1);
  });

  it("every name in ICON_KEYWORDS has an entry in RECOMMENDED_ICONS", () => {
    for (const [name] of ICON_KEYWORDS) expect(RECOMMENDED_ICONS[name], name).toBeDefined();
    expect(Object.keys(RECOMMENDED_ICONS).length).toBe(ICON_KEYWORDS.length);
  });

  it("names from the Object prototype (lucide:constructor, lucide:to-string) render without an error", () => {
    for (const icon of ["lucide:constructor", "lucide:to-string", "lucide:has-own-property"]) {
      const { container, unmount } = render(<PageIcon icon={icon} size={16} />);
      expect(container.querySelector("svg")).not.toBeNull();
      unmount();
    }
  });
});
