import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AuthShell } from "./auth-shell";

describe("AuthShell", () => {
  it("web: tło bez siatki", () => {
    const { container } = render(<AuthShell>treść</AuthShell>);
    const korzen = container.firstElementChild as HTMLElement;
    expect(korzen.className).not.toContain("linear-gradient");
    expect(korzen.className).not.toContain("bg-[length:48px_48px]");
    expect(korzen).toHaveClass("bg-panel");
  });

  it("headerNote jako szara odznaka bez font-mono", () => {
    render(<AuthShell headerNote="krok 1 / 3">treść</AuthShell>);
    const nota = screen.getByText("krok 1 / 3");
    expect(nota).not.toHaveClass("font-mono");
    expect(nota).toHaveClass("bg-subtle", "text-foreground", "h-[22px]", "tabular-nums");
  });

  it("akcja nagłówka jako przycisk outline 32 px", () => {
    render(
      <AuthShell headerAction={{ href: "/rejestracja", label: "Załóż konto" }}>
        treść
      </AuthShell>,
    );
    const link = screen.getByRole("link", { name: "Załóż konto" });
    expect(link).toHaveAttribute("href", "/rejestracja");
    expect(link).toHaveClass("border-input", "bg-white", "h-8", "rounded-md");
  });

  it("karta: ramka, promień i cień z tokenów", () => {
    render(<AuthShell>treść</AuthShell>);
    const karta = screen.getByText("treść");
    expect(karta).toHaveClass("rounded-lg", "border-border", "shadow-card");
    expect(karta.className).not.toContain("rgba(");
    // Padding jak w makietach: 24 px poziomo, 28 px pionowo
    expect(karta).toHaveClass("px-6", "py-7");
  });

  it("footer renderuje pasek stopki karty", () => {
    render(<AuthShell footer="Link był jednorazowy">treść</AuthShell>);
    const stopka = screen.getByText("Link był jednorazowy");
    expect(stopka).toHaveClass("border-t", "bg-black/[.025]", "justify-center", "text-[13px]", "text-muted-foreground");
    expect(stopka).toHaveClass("rounded-b-[15px]");
  });

  it("brak footer i progress nie dodaje elementów", () => {
    const { container } = render(<AuthShell>treść</AuthShell>);
    expect(container.querySelector("[data-testid='auth-progress']")).toBeNull();
    expect(container.querySelector(".border-t")).toBeNull();
  });

  it("progress renderuje total segmentów, step wypełnionych", () => {
    render(<AuthShell progress={{ step: 2, total: 3 }}>treść</AuthShell>);
    const pasek = screen.getByTestId("auth-progress");
    expect(pasek).toHaveAttribute("aria-hidden", "true");
    expect(pasek.children).toHaveLength(3);
    expect(pasek.children[0]).toHaveClass("bg-foreground");
    expect(pasek.children[1]).toHaveClass("bg-foreground");
    expect(pasek.children[2]).toHaveClass("bg-border");
    expect(pasek.children[2]).not.toHaveClass("bg-foreground");
  });

  it("z aside: dwie kolumny, karta bez ramki i cienia, panel w prawej kolumnie", () => {
    const { container } = render(
      <AuthShell aside={<aside aria-label="panel">panel</aside>}>treść</AuthShell>,
    );
    const korzen = container.firstElementChild as HTMLElement;
    expect(korzen).toHaveClass(
      "grid-cols-2",
      "max-[1100px]:grid-cols-1",
      "bg-white",
    );
    expect(korzen).not.toHaveClass("bg-panel");
    const karta = screen.getByText("treść");
    expect(karta).toHaveClass("border-0", "shadow-none", "px-0");
    expect(screen.getByRole("complementary", { name: "panel" })).toBeInTheDocument();
  });

  it("bez aside: układ jak dotąd", () => {
    const { container } = render(<AuthShell>treść</AuthShell>);
    const korzen = container.firstElementChild as HTMLElement;
    expect(korzen).toHaveClass("bg-panel");
    expect(korzen.className).not.toContain("grid-cols-2");
    expect(screen.getByText("treść")).not.toHaveClass("border-0");
  });

  it("headerSlot zastępuje akcję nagłówka na webie", () => {
    render(
      <AuthShell
        headerAction={{ href: "/x", label: "Akcja" }}
        headerSlot={<button type="button">Wyloguj się</button>}
      >
        treść
      </AuthShell>,
    );
    expect(screen.getByRole("button", { name: "Wyloguj się" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Akcja" })).toBeNull();
  });
});
