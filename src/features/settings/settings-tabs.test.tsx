import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SETTINGS_TABS, SettingsTabs } from "./settings-tabs";

describe("SettingsTabs", () => {
  it("ma 6 zakładek z właściwymi adresami", () => {
    expect(SETTINGS_TABS.map((t) => t.slug)).toEqual([
      "ogolne",
      "konto",
      "plan",
      "powiadomienia",
      "kalendarz",
      "sejf",
    ]);
    render(<SettingsTabs active="ogolne" />);
    const nav = screen.getByRole("navigation", { name: "Sekcje ustawień" });
    expect(nav.querySelectorAll("a")).toHaveLength(6);
    expect(
      screen.getByRole("link", { name: "Konto i bezpieczeństwo" }),
    ).toHaveAttribute("href", "/ustawienia/konto");
  });

  it("aktywna zakładka ma aria-current", () => {
    render(<SettingsTabs active="sejf" />);
    expect(screen.getByRole("link", { name: "Sejf" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Ogólne" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("bez etykiet grup „Konto” i „Moduły”; każda zakładka ma opis", () => {
    render(<SettingsTabs active="ogolne" />);
    expect(screen.queryByText("Konto", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText("Moduły", { exact: true })).not.toBeInTheDocument();
    for (const t of SETTINGS_TABS) expect(t.description.length).toBeGreaterThan(0);
  });

  it("opisy zakładek jak w makietach", () => {
    const opis = (slug: string) => SETTINGS_TABS.find((t) => t.slug === slug);
    expect(opis("ogolne")?.description).toBe("Profil, cele oraz wygląd i region aplikacji.");
    expect(opis("plan")?.description).toBe("Twój plan, wykorzystanie limitów i faktury.");
    expect(opis("plan")?.descriptionPro).toBe("Twój plan, metoda płatności i faktury.");
    expect(opis("sejf")?.description).toBe(
      "Blokada, hasło główne i odzyskiwanie dostępu do modułu Hasła.",
    );
  });

  it("zakładki poziomo: aktywna z kreską 2 px, nieaktywna z hoverem", () => {
    render(<SettingsTabs active="ogolne" />);
    expect(screen.getByRole("navigation", { name: "Sekcje ustawień" })).toHaveClass(
      "flex-wrap",
      "gap-[22px]",
      "border-b",
    );
    const aktywna = screen.getByRole("link", { name: "Ogólne" });
    expect(aktywna).toHaveAttribute("aria-current", "page");
    expect(aktywna).toHaveClass("h-10", "text-foreground", "after:bg-foreground", "after:h-0.5");
    const nieaktywna = screen.getByRole("link", { name: "Sejf" });
    expect(nieaktywna).toHaveClass("h-10", "text-[#52525b]", "hover:text-foreground");
    expect(nieaktywna).not.toHaveClass("after:bg-foreground");
  });

  it("telefon: poziomy pasek ukryty (zakładki są w indeksie /ustawienia)", () => {
    render(<SettingsTabs active="ogolne" />);
    expect(
      screen.getByRole("navigation", { name: "Sekcje ustawień" }),
    ).toHaveClass("max-[799px]:hidden");
  });

  it("każda zakładka ma opis do indeksu telefonu", () => {
    for (const t of SETTINGS_TABS) expect(t.phoneHint.length).toBeGreaterThan(0);
  });
});
