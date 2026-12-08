import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

// Dzwonek w nagłówku używa routera i akcji serwera
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/notifications/inbox-actions", () => ({ markRead: vi.fn() }));

import { ModuleHeader } from "./module-header";
import { SidebarStateProvider } from "./sidebar-state";

describe("ModuleHeader", () => {
  it("web i telefon mają h1 z tytułem modułu (każdy widoczny tylko w swojej szerokości)", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <ModuleHeader title="Kalendarz" />
      </SidebarStateProvider>,
    );
    const naglowki = screen.getAllByRole("heading", {
      level: 1,
      name: "Kalendarz",
    });
    expect(naglowki).toHaveLength(2);
    // Web: .nw-top z okruszkami „⌂ rhytm / Kalendarz” — h1 w nagłówku ukrytym na telefonie
    const web = naglowki.find((h) =>
      h.closest("header")?.classList.contains("max-[799px]:hidden"),
    );
    expect(web).toBeDefined();
    expect(web).toHaveClass("text-sm", "font-medium", "text-foreground");
    const naglowek = web!.closest("header")!;
    expect(naglowek).toHaveClass("min-h-14", "border-b", "border-border", "px-8", "py-2", "bg-white");
    expect(naglowek).toHaveTextContent("rhytm/Kalendarz");
    expect(naglowek).not.toHaveTextContent("Moduły");

    const okruszki = within(naglowek).getByRole("navigation", { name: "Okruszki" });
    expect(okruszki).toHaveClass("gap-2", "text-sm", "text-muted-foreground");
    // Przycisk paska bocznego (ikona panelu) przed „rhytm”; telefon nie ma ani jego, ani linku
    expect(okruszki.firstElementChild).toBe(within(okruszki).getByRole("button", { name: "Schowaj pasek boczny" }));
    expect(screen.getAllByRole("link", { name: "rhytm" })).toHaveLength(1);
    expect(within(okruszki).getByRole("link", { name: "rhytm" })).toHaveAttribute("href", "/dzis");
  });

  it("webParent stoi między „rhytm” a tytułem: „rhytm / Moduły / Books”", () => {
    render(<ModuleHeader title="Books" webParent="Moduły" />);
    const web = screen
      .getAllByRole("heading", { level: 1, name: "Books" })
      .find((h) => h.closest("header")?.classList.contains("max-[799px]:hidden"));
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
    const h1 = screen
      .getAllByRole("heading", { level: 1, name: "Dziś" })
      .find((h) => h.closest("header")?.classList.contains("max-[799px]:hidden"))!;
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
    const naglowek = screen.getAllByRole("heading", { level: 1, name: "Dziś" })[0].closest("header")!;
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

  it("telefon: .m-head z .lbl nad tytułem .m-title (CMPages), bez etykiety mono", () => {
    render(<ModuleHeader title="Strony" phoneLabel="Twoje tabele i notatki" />);
    const tel = screen
      .getAllByRole("heading", { level: 1, name: "Strony" })
      .find((h) => h.closest("header")?.classList.contains("min-[800px]:hidden"))!;
    expect(tel).toHaveClass("m-title");
    expect(tel).not.toHaveClass("text-[28px]");
    const naglowek = tel.closest("header")!;
    expect(naglowek).toHaveClass("m-head", "py-1");
    const etykieta = screen.getByText("Twoje tabele i notatki");
    expect(etykieta).toHaveClass("text-xs", "font-medium", "text-muted-foreground");
    expect(etykieta).not.toHaveClass("font-mono");
    expect(etykieta).not.toHaveClass("uppercase");
  });

  it("phoneBack: link 44 px ze strzałką przed tytułem, nazwa z label", () => {
    render(<ModuleHeader title="Nawyk" phoneBack={{ href: "/nawyki", label: "Wstecz" }} />);
    const wstecz = screen.getByRole("link", { name: "Wstecz" });
    expect(wstecz).toHaveAttribute("href", "/nawyki");
    expect(wstecz).toHaveClass("max-[799px]:h-11", "max-[799px]:w-11");
    expect(wstecz.querySelector("svg")).toHaveAttribute("width", "20");
    const tel = screen
      .getAllByRole("heading", { level: 1, name: "Nawyk" })
      .find((h) => h.closest("header")?.classList.contains("min-[800px]:hidden"))!;
    expect(
      wstecz.compareDocumentPosition(tel) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(tel.closest("header")).toHaveClass("px-2");
  });

  it("phoneActions po prawej, ⚙ (phoneSettingsLink) jako pierwsza akcja", () => {
    render(
      <ModuleHeader
        title="Strony"
        phoneSettingsLink
        phoneActions={<button type="button">Nowa strona</button>}
      />,
    );
    const ustawienia = screen.getByRole("link", { name: "Ustawienia" });
    expect(ustawienia).toHaveAttribute("href", "/ustawienia");
    expect(ustawienia).toHaveClass("max-[799px]:h-11", "max-[799px]:w-11");
    const nowa = screen.getByRole("button", { name: "Nowa strona" });
    expect(ustawienia.parentElement).toBe(nowa.parentElement);
    expect(
      ustawienia.compareDocumentPosition(nowa) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const tel = screen
      .getAllByRole("heading", { level: 1, name: "Strony" })
      .find((h) => h.closest("header")?.classList.contains("min-[800px]:hidden"))!;
    expect(
      tel.compareDocumentPosition(nowa) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("phoneCenterTitle: tytuł na środku, z przeciwwagą 44 px gdy brak akcji (CMSettings)", () => {
    const { container } = render(
      <ModuleHeader
        title="Ustawienia"
        phoneCenterTitle
        phoneBack={{ href: "/dzis", label: "Wstecz" }}
      />,
    );
    const tel = screen
      .getAllByRole("heading", { level: 1, name: "Ustawienia" })
      .find((h) => h.closest("header")?.classList.contains("min-[800px]:hidden"))!;
    expect(tel.parentElement).toHaveClass("text-center");
    expect(container.querySelector("header.m-head > span.w-11")).not.toBeNull();
  });

  it("webOnly: bez nagłówka telefonu", () => {
    render(<ModuleHeader title="Dziś" webOnly />);
    expect(screen.getAllByRole("heading", { level: 1, name: "Dziś" })).toHaveLength(1);
  });

  it("poza powłoką (bez providera paska) nagłówek web nie ma ani dzwonka, ani przełącznika", () => {
    render(<ModuleHeader title="Dziś" webAction={<button type="button">Dodaj blok</button>} />);
    expect(screen.queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /pasek boczny/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Dodaj blok" })).toBeInTheDocument();
  });

  it("phoneOnly nie renderuje ani dzwonka, ani przełącznika paska", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <ModuleHeader title="Szablony" phoneOnly />
      </SidebarStateProvider>,
    );
    expect(screen.queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /pasek boczny/ })).toBeNull();
  });

  it("phoneOnly: tylko nagłówek telefonu, bez .topbar web", () => {
    const { container } = render(
      <ModuleHeader
        title="Szablony treningów"
        phoneOnly
        phoneBack={{ href: "/sport", label: "Wstecz" }}
      />,
    );
    expect(
      screen.getAllByRole("heading", { level: 1, name: "Szablony treningów" }),
    ).toHaveLength(1);
    expect(container.querySelectorAll("header")).toHaveLength(1);
    expect(container.querySelector("header")).toHaveClass("m-head");
    expect(screen.getByRole("link", { name: "Wstecz" })).toHaveAttribute(
      "href",
      "/sport",
    );
  });
});
