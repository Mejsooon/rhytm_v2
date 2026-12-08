import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/notifications/inbox-actions", () => ({ markRead: vi.fn() }));
vi.mock("@/features/vault/vault-provider", () => ({ useVault: () => ({ status: "zablokowany" }) }));

import type { PageSummary } from "@/features/pages/load-pages";
import { MMore } from "./m-more";

function strona(id: string, title: string, reszta: Partial<PageSummary> = {}): PageSummary {
  return { id, title, icon: "lucide:book-open", favorite: false, hidden: false, templateKey: "books", position: 0, rowCount: 0, ...reszta };
}

const UZYTKOWNIK = { displayName: "Mejson", email: "mejson@rhytm.app" };
const STRONY = [
  strona("p", "Projekty", { templateKey: "projects", rowCount: 3 }),
  strona("b", "Książki", { templateKey: "books", rowCount: 1 }),
  strona("w", "Strony WWW", { templateKey: "websites", hidden: true }),
];

describe("MMore", () => {
  it("tytuł „Więcej” i karta konta z e-mailem i planem prowadzi do konta", () => {
    render(<MMore user={UZYTKOWNIK} plan="free" pages={STRONY} counts={{}} />);
    expect(screen.getAllByRole("heading", { level: 1, name: "Więcej" }).length).toBeGreaterThan(0);
    const konto = screen.getByRole("link", { name: /Mejson/ });
    expect(konto).toHaveAttribute("href", "/ustawienia/konto");
    expect(konto).toHaveTextContent("mejson@rhytm.app · Plan Free");
    expect(konto).toHaveTextContent("M");
  });

  it("plan Pro i nieznany plan w karcie konta", () => {
    const { rerender } = render(<MMore user={UZYTKOWNIK} plan="pro" pages={[]} counts={{}} />);
    expect(screen.getByRole("link", { name: /Mejson/ })).toHaveTextContent("mejson@rhytm.app · Plan Pro");
    rerender(<MMore user={UZYTKOWNIK} plan={undefined} pages={[]} counts={{}} />);
    expect(screen.getByRole("link", { name: /Mejson/ })).not.toHaveTextContent("Plan");
  });

  it("„Moduły” z „Dodaj” do /wiecej/moduly; lista: Hasła i włączone moduły w kolejności, bez ukrytych", () => {
    render(<MMore user={UZYTKOWNIK} plan="free" pages={STRONY} counts={{ hasla: 14 }} />);
    expect(screen.getByRole("link", { name: "Dodaj" })).toHaveAttribute("href", "/wiecej/moduly");
    const lista = screen.getByRole("list", { name: "Moduły" });
    const linki = within(lista).getAllByRole("link");
    expect(linki.map((l) => l.getAttribute("href"))).toEqual(["/hasla", "/strony/p", "/strony/b"]);
    expect(linki[0]).toHaveTextContent("Sejf zablokowany · 14 haseł");
    expect(linki[1]).toHaveTextContent("3 wiersze");
    expect(screen.queryByText("Strony WWW")).not.toBeInTheDocument();
  });

  it("sekcja „Aplikacja”: Subskrypcje, Kosz, Ustawienia, Pomoc i opinie; karta planu", () => {
    render(<MMore user={UZYTKOWNIK} plan="free" pages={[]} counts={{ subskrypcje: 12 }} />);
    const lista = screen.getByRole("list", { name: "Aplikacja" });
    const linki = within(lista).getAllByRole("link");
    expect(linki.map((l) => [l.getAttribute("href"), l.querySelector("b")?.textContent])).toEqual([
      ["/subskrypcje", "Subskrypcje"],
      ["/ustawienia/kosz", "Kosz"],
      ["/ustawienia", "Ustawienia"],
      ["/ustawienia/pomoc", "Pomoc i opinie"],
    ]);
    expect(linki[0]).toHaveTextContent("12 aktywnych");
    expect(screen.getByRole("link", { name: /rhytm Pro/ })).toHaveAttribute("href", "/ustawienia/plan");
  });

  it("karta „rhytm Pro” znika przy planie Pro", () => {
    render(<MMore user={UZYTKOWNIK} plan="pro" pages={[]} counts={{}} />);
    expect(screen.queryByRole("link", { name: /rhytm Pro/ })).not.toBeInTheDocument();
  });

  it("odmiana: 1 hasło, 2 hasła, 1 aktywna, 3 aktywne", () => {
    const { rerender } = render(<MMore user={UZYTKOWNIK} plan="free" pages={[]} counts={{ hasla: 1, subskrypcje: 1 }} />);
    expect(screen.getByRole("link", { name: /Hasła/ })).toHaveTextContent("1 hasło");
    expect(screen.getByRole("link", { name: /Subskrypcje/ })).toHaveTextContent("1 aktywna");
    rerender(<MMore user={UZYTKOWNIK} plan="free" pages={[]} counts={{ hasla: 2, subskrypcje: 3 }} />);
    expect(screen.getByRole("link", { name: /Hasła/ })).toHaveTextContent("2 hasła");
    expect(screen.getByRole("link", { name: /Subskrypcje/ })).toHaveTextContent("3 aktywne");
  });

  it("na webie ta sama treść w wąskiej kolumnie (bez chowania od 800 px)", () => {
    const { container } = render(<MMore user={UZYTKOWNIK} plan="free" pages={[]} counts={{}} />);
    const kolumna = container.querySelector("[data-kolumna]")!;
    expect(kolumna).toHaveClass("max-w-[480px]", "mx-auto");
    expect(container.firstElementChild!.className).not.toContain("min-[800px]:hidden");
  });
});
