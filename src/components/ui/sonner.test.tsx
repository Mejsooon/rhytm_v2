import { act, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { toast } from "sonner";

vi.mock("geist/font/sans", () => ({ GeistSans: { variable: "sans" } }));
vi.mock("geist/font/mono", () => ({ GeistMono: { variable: "mono" } }));
vi.mock("next/font/google", () => ({ DM_Sans: () => ({ variable: "dm-sans" }) }));

import RootLayout from "@/app/layout";
import { Toaster } from "./sonner";

describe("Toaster", () => {
  it("shows a toast at the bottom center with the --toast-bottom offset", async () => {
    const { container } = render(<Toaster />);
    act(() => {
      toast.success("Dodano");
    });
    expect(await screen.findByText("Dodano")).toBeInTheDocument();
    const list = container.querySelector(
      "[data-sonner-toaster]",
    ) as HTMLElement;
    expect(list).toHaveAttribute("data-y-position", "bottom");
    expect(list).toHaveAttribute("data-x-position", "center");
    expect(list.style.getPropertyValue("--offset-bottom")).toBe(
      "var(--toast-bottom)",
    );
    expect(list.style.getPropertyValue("--mobile-offset-bottom")).toBe(
      "var(--toast-bottom)",
    );
  });

  it("the root layout mounts Toaster for the whole app", () => {
    const html = renderToStaticMarkup(
      RootLayout({ children: <p>treść</p> } as Parameters<
        typeof RootLayout
      >[0]),
    );
    // Sonner renders a notification region (a section with aria-label "Notifications …")
    expect(html).toMatch(/<section[^>]*aria-label="Notifications/);
    expect(html).toContain("treść");
  });
});
