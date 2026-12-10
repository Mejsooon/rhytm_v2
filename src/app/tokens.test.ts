import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

// Wartości z tabeli „Tokeny COSS” (wiążące)
const tokeny: Record<string, string> = {
  background: "#ffffff",
  card: "#ffffff",
  popover: "#ffffff",
  foreground: "#18181b",
  "card-foreground": "#18181b",
  "popover-foreground": "#18181b",
  primary: "#18181b",
  "primary-hover": "#27272a",
  "primary-foreground": "#fafafa",
  "soft-foreground": "rgba(24,24,27,.8)",
  "muted-foreground": "#6b6b73",
  meta: "#6b6b73",
  "faint-foreground": "#737373",
  muted: "rgba(0,0,0,.04)",
  accent: "rgba(0,0,0,.04)",
  secondary: "rgba(0,0,0,.04)",
  hover: "rgba(0,0,0,.04)",
  active: "rgba(0,0,0,.06)",
  panel: "#fafafa",
  // Pasek boczny białe tło jak .sb w CMToday (shadcn Sidebar, 2026-12-08)
  sidebar: "#ffffff",
  "accent-foreground": "#18181b",
  "secondary-foreground": "#18181b",
  border: "rgba(0,0,0,.07)",
  "border-soft": "rgba(0,0,0,.06)",
  "sidebar-border": "rgba(0,0,0,.07)",
  input: "rgba(0,0,0,.1)",
  "border-strong": "rgba(0,0,0,.16)",
  ring: "#6b6b73",
  destructive: "#ef4444",
  "destructive-hover": "#f05252",
  "destructive-strong": "#dc2626",
  "destructive-foreground": "#b91c1c",
  "destructive-soft": "#fef2f2",
  "destructive-border": "rgba(239,68,68,.24)",
  success: "#15803d",
  "accent-brand": "#15803d",
  "success-soft": "#ecfdf3",
  "success-border": "rgba(21,128,61,.24)",
  info: "#3b82f6",
  "info-foreground": "#1d4ed8",
  "info-soft": "#eff6ff",
  "info-border": "rgba(59,130,246,.24)",
  warning: "#f59e0b",
  "warning-foreground": "#92400e",
  "warning-soft": "#fef6e0",
  "warning-border": "rgba(245,158,11,.28)",
  subtle: "#f4f4f5",
  "field-border": "rgba(0,0,0,.42)",
  data: "#6b9a78",
  "data-soft": "#c9dccd",
  lime: "#fde68a",
  "lime-foreground": "#713f12",
  brand: "#3f7350",
  "brand-soft": "#f1f6f2",
  "brand-foreground": "#2f5239",
  "brand-border": "#a7c4ae",
  // shadcn Sidebar i Charts z makiety CMToday
  "sidebar-foreground": "#3f3f46",
  "sidebar-primary": "#3f7350",
  "sidebar-primary-foreground": "#ffffff",
  "sidebar-accent": "#f4f4f5",
  "sidebar-accent-foreground": "#18181b",
  "sidebar-ring": "#3f7350",
  "chart-1": "#3f7350",
  "chart-2": "#8fb0f0",
  "chart-3": "#86cfa0",
  "chart-4": "#f3a06f",
  "chart-5": "#f0cf72",
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/,/g, ",\\s*");

// Tokeny COSS muszą występować w globals.css dokładnie z tymi wartościami
describe("tokeny globals.css", () => {
  it("tokeny COSS w :root", () => {
    for (const [nazwa, wartosc] of Object.entries(tokeny)) {
      expect(css, nazwa).toMatch(new RegExp(`--${nazwa}:\\s*${esc(wartosc)};`));
    }
    expect(css).toMatch(/--radius:\s*8px;/);
  });

  it("poziomy heatmapy: heat-1 jasna, heat-2 stonowana zieleń (decyzja 2026-11-20)", () => {
    expect(css).toMatch(/--heat-1:\s*#bbe5cc;/);
    expect(css).toMatch(/--heat-2:\s*#86c99f;/);
    expect(css).toContain("--color-heat-2: var(--heat-2)");
  });

  it("@theme mapuje tokeny i promienie", () => {
    for (const nazwa of Object.keys(tokeny)) {
      expect(css, nazwa).toContain(`--color-${nazwa}: var(--${nazwa})`);
    }
    expect(css).toContain("--radius-sm: 6px");
    expect(css).toContain("--radius-md: var(--radius)");
    expect(css).toContain("--radius-lg: 12px");
    expect(css).toContain("--radius-xl: 16px");
    expect(css).toContain("--shadow-xs: 0 1px 2px rgba(0, 0, 0, .05)");
    expect(css).toMatch(/--shadow-lg:\s*0 10px 15px -3px rgba\(0, 0, 0, \.06\),\s*0 4px 6px -4px rgba\(0, 0, 0, \.06\)/);
    expect(css).toContain("--shadow-btn: 0 1px 2px rgba(0, 0, 0, .04)");
    expect(css).toContain("--shadow-card: 0 0 #0000");
    expect(css).toContain("--shadow-focus: 0 0 0 2px #fff, 0 0 0 4px var(--ring)");
    expect(css).toContain("--shadow-focus-inset: inset 0 0 0 2px var(--ring)");
    expect(css).toContain("--shadow-halo: 0 0 0 3px color-mix(in srgb, var(--ring) 24%, transparent)");
    expect(css).toMatch(/--shadow-pop:[^;]*0 24px 48px -12px rgba\(0, 0, 0, \.14\)/);
    expect(css).toContain('--font-sans: "Inter Variable"');
    expect(css).toContain('font-feature-settings: "cv11"');
  });

  it("ograniczony ruch, gdy system o to prosi", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation-duration:\s*\.01ms !important[\s\S]*transition-duration:\s*\.01ms !important/);
  });

  it("nie ma ciemnego motywu", () => {
    expect(css).not.toMatch(/\.dark|prefers-color-scheme/);
  });

  it("html bez nadpisanego font-size (rem zostaje 16 px), body ma 14 px", () => {
    const html = css.match(/(?:^|\s)html\s*\{([^}]*)\}/)?.[1] ?? "";
    const body = css.match(/(?:^|\s)body\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(html).not.toMatch(/font-size/);
    expect(body).toMatch(/font-size:\s*14px/);
  });

  it("narzędzie m-row (@utility) z wartościami z makiet CM-BASE, a html ma min. 800 px", () => {
    const m = css.match(/@utility m-row \{([\s\S]*?)\n\}/);
    expect(m).not.toBeNull();
    expect(m?.[1]).toContain("min-height: 48px");
    expect(m?.[1]).toMatch(/&:last-child \{\s*border-bottom: 0;/);
    expect(css).not.toMatch(/@utility m-(head|title|grab|step|hit|stats?|stat-v|sec-h|plan-block|auth-card) /);
    expect(css).toMatch(/html \{\s*min-width: 800px;/);
    // „*/” w środku komentarza (np. ścieżka z gwiazdką) zamyka go za wcześnie i psuje cały arkusz
    expect(css.split("/*").length).toBe(css.split("*/").length);
  });
});

// Ręcznie stylowane checkboxy, radia i pola poza kontrolkami: obrys ≥ 3:1 (WCAG 1.4.11)
it("ręczne checkboxy i pola mają obrys 3:1, a błąd sejfu pełną czerwień", () => {
  const czytaj = (p: string) => readFileSync(join(process.cwd(), "src/features", p), "utf8");
  for (const p of ["today/today-habits.tsx", "sport/gym-dialogs.tsx"]) {
    expect(czytaj(p), p).not.toMatch(/border-black\/(20|25|30)(?!\d)/);
    expect(czytaj(p), p).toContain("border-field-border");
  }
  expect(czytaj("vault/vault-unlock-card.tsx")).toContain("has-[input[aria-invalid=true]]:border-destructive-strong");
});
