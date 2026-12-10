import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

// Dzwonek w nagłówku używa routera i akcji serwera
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/notifications/inbox-actions", () => ({ markRead: vi.fn() }));

import { ModuleHeader } from "./module-header";
import { SidebarStateProvider } from "./sidebar-state";

describe("ModuleHeader", () => {
  it("h1 z tytułem modułu w okruszkach", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <ModuleHeader title="Kalendarz" />
      </SidebarStateProvider>,
    );
    // .nw-top z okruszkami „⌂ rhytm / Kalendarz”
    const web = screen.getByRole("heading", { level: 1, name: "Kalendarz" });
    expect(web).toHaveClass("text-sm", "font-medium", "text-foreground");
    const naglowek = web!.closest("header")!;
    expect(naglowek).toHaveClass("min-h-14", "border-b", "border-border", "px-8", "py-2", "bg-white");
    expect(naglowek).toHaveTextContent("rhytm/Kalendarz");
    expect(naglowek).not.toHaveTextContent("Moduły");

    const okruszki = within(naglowek).getByRole("navigation", { name: "Okruszki" });
    expect(okruszki).toHaveClass("gap-2", "text-sm", "text-muted-foreground");
    // Przycisk paska bocznego (ikona panelu) przed „rhytm”
    expect(okruszki.firstElementChild).toBe(within(okruszki).getByRole("button", { name: "Schowaj pasek boczny" }));
    expect(within(okruszki).getByRole("link", { name: "rhytm" })).toHaveAttribute("href", "/dzis");
  });

  it("webParent stoi między „rhytm” a tytułem: „rhytm / Moduły / Books”", () => {
    render(<ModuleHeader title="Books" webParent="Moduły" />);
    const web = screen.getByRole("heading", { level: 1, name: "Books" });
    expect(web).toHaveClass("text-sm", "font-medium", "text-foreground");
    expect(web!.closest("header")).toHaveTextContent("rhytm/Moduły/Books");
  });

  it("webMeta stoi tuż za tytułem, a webAction po prawej (CToday)", () => {
    render(
      <ModuleHeader
        title="Dziś"
        webMeta={<span>wtorek · 17.11.2026</span>}
        webAction={<button type="button">Nowy blok</button>}
      />,
    );
    const meta = screen.getByText("wtorek · 17.11.2026");
    const h1 = screen.getByRole("heading", { level: 1, name: "Dziś" });
    // Ta sama lewa grupa co okruszki; przycisk poza nią
    expect(meta.parentElement).toBe(h1.closest("nav")!.parentElement);
    expect(meta.parentElement).not.toContainElement(
      screen.getByRole("button", { name: "Nowy blok" }),
    );
  });

  it("przy schowanym pasku ten sam przycisk nazywa się „Pokaż pasek boczny” i rozwija pasek", async () => {
    render(
      <SidebarStateProvider initialCollapsed>
        <ModuleHeader title="Dziś" />
      </SidebarStateProvider>,
    );
    expect(screen.queryByRole("button", { name: "Schowaj pasek boczny" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Pokaż pasek boczny" }));
    expect(screen.getByRole("button", { name: "Schowaj pasek boczny" })).toBeInTheDocument();
  });

  it("po prawej dzwonek stoi przed webAction, a webBefore przed dzwonkiem; po lewej przełącznik przed „rhytm”", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <ModuleHeader
          title="Dziś"
          webBefore={<span>zegar</span>}
          webAction={<button type="button">Dodaj blok</button>}
        />
      </SidebarStateProvider>,
    );
    const naglowek = screen.getByRole("heading", { level: 1, name: "Dziś" }).closest("header")!;
    const przelacznik = within(naglowek).getByRole("button", { name: "Schowaj pasek boczny" });
    const rhytm = within(naglowek).getByRole("link", { name: "rhytm" });
    const zegar = within(naglowek).getByText("zegar");
    const dzwonek = within(naglowek).getByRole("button", { name: /Powiadomienia/ });
    const akcja = within(naglowek).getByRole("button", { name: "Dodaj blok" });
    const przed = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(przed(przelacznik, rhytm)).toBe(true);
    expect(przed(rhytm, zegar)).toBe(true);
    expect(przed(zegar, dzwonek)).toBe(true);
    expect(przed(dzwonek, akcja)).toBe(true);
  });

  it("poza powłoką (bez providera paska) nagłówek web nie ma ani dzwonka, ani przełącznika", () => {
    render(<ModuleHeader title="Dziś" webAction={<button type="button">Dodaj blok</button>} />);
    expect(screen.queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /pasek boczny/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Dodaj blok" })).toBeInTheDocument();
  });
});
