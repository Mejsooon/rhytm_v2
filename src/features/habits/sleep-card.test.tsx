import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { SleepCard } from "./sleep-card";
import type { SleepLog } from "./sleep";

const SEN: SleepLog[] = [
  {
    date: "2026-11-16",
    sleptAt: "23:00",
    wokeAt: "07:30",
    wakeups: null,
    feeling: null,
    tags: [],
    note: null,
  },
  {
    date: "2026-11-17",
    sleptAt: "23:48",
    wokeAt: "07:00",
    wakeups: null,
    feeling: 4,
    tags: [],
    note: null,
  },
];

const slupki = () => document.querySelectorAll("[data-sleep-bar]");

describe("SleepCard", () => {
  it("ostatnia noc z godzinami i samopoczuciem", () => {
    render(
      <SleepCard sleepLogs={SEN} today="2026-11-17" goalMin={480} clock="24" />,
    );
    expect(screen.getByText("Ostatnia noc · 16/17.11")).toBeInTheDocument();
    expect(screen.getByText("7:12")).toBeInTheDocument();
    expect(screen.getByText(/23:48 → 07:00 ·/)).toHaveTextContent("23:48 → 07:00 · 7:12 · samopoczucie 4/5");
  });

  it("zegar 12 h zmienia format godzin", () => {
    render(
      <SleepCard sleepLogs={SEN} today="2026-11-17" goalMin={480} clock="12" />,
    );
    expect(screen.getByText(/^11:48 PM → 7:00 AM/)).toBeInTheDocument();
  });

  it("przełącznik 14 / 30 zmienia liczbę słupków", async () => {
    render(
      <SleepCard sleepLogs={SEN} today="2026-11-17" goalMin={480} clock="24" />,
    );
    expect(slupki()).toHaveLength(14);
    await userEvent.click(screen.getByRole("radio", { name: "30 nocy" }));
    expect(slupki()).toHaveLength(30);
  });

  it("słupek ≥ cel jest ciemny, a dymek pokazuje „pn 16.11” i „8:30 h snu · cel osiągnięty”", () => {
    render(
      <SleepCard sleepLogs={SEN} today="2026-11-17" goalMin={480} clock="24" />,
    );
    const powyzej = screen.getByLabelText("16.11 · 8:30");
    const ponizej = screen.getByLabelText("17.11 · 7:12");
    expect(powyzej.className).toContain("bg-[#6b9a78]");
    expect(ponizej.className).toContain("bg-[#a7c4ae]");
    fireEvent.mouseEnter(powyzej);
    // Dzień tygodnia + data, potem czas i stan celu (CHabits.dc.html)
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "pn 16.11 · 8:30 h snu · cel osiągnięty",
    );
    expect(screen.getByRole("tooltip").parentElement).toBe(document.body);
    expect(screen.getByText("cel 8 h")).toBeInTheDocument();
  });

  it("trzy liczby: średnia, noce z celem i regularność; „Pory snu” z oknem", async () => {
    render(
      <SleepCard sleepLogs={SEN} today="2026-11-17" goalMin={480} clock="24" bedtime="23:00" />,
    );
    expect(screen.getByText("7:51")).toBeInTheDocument();
    expect(screen.getByText("1 / 14")).toBeInTheDocument();
    expect(screen.getByText("±24 min")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Pory snu" }));
    expect(screen.getByText("Okno snu 23:00–07:00")).toBeInTheDocument();
    expect(screen.getByLabelText("16.11 · 23:00–07:30").className).toContain("bg-[#6b9a78]");
    expect(screen.getByLabelText("17.11 · 23:48–07:00").className).toContain("bg-[#a7c4ae]");
  });

  it("karta snu bez wpisów pokazuje stan pusty", () => {
    render(
      <SleepCard sleepLogs={[]} today="2026-11-17" goalMin={480} clock="24" />,
    );
    expect(screen.getByText("Brak wpisów snu.")).toBeInTheDocument();
    expect(screen.queryByText(/→/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edytuj ostatnią noc/ })).not.toBeInTheDocument();
    // Wykres bez dzielenia przez zero: 14 pustych słupków o wysokości 0, bez fokusu
    expect(slupki()).toHaveLength(14);
    for (const b of slupki()) {
      expect((b as HTMLElement).style.height).toBe("0px");
      expect(b).not.toHaveAttribute("tabindex");
    }
    // Linia celu i podpis „cel 8 h” zostają
    expect(screen.getByText("cel 8 h")).toBeInTheDocument();
    expect(screen.getByText("17.11")).toBeInTheDocument();
  });

  it("karta i wykres jak w makiecie CHabits", () => {
    render(
      <SleepCard sleepLogs={SEN} today="2026-11-17" goalMin={480} clock="24" />,
    );
    const karta = screen.getByRole("heading", { name: "Sen" }).closest("section");
    expect(karta).toHaveClass("rounded-xl", "border-border", "shadow-card", "bg-clip-padding");
    expect(screen.getByRole("heading", { name: "Sen" })).toHaveClass("text-base", "font-semibold");
    // Podpis celu jako odznaka .bdg.ok
    expect(screen.getByText("cel 8 h")).toHaveClass("bg-[#fde68a]", "text-[#713f12]", "rounded-md");
    // Słupki z zaokrągleniem 3 px u góry
    expect(screen.getByLabelText("17.11 · 7:12")).toHaveClass("rounded-t-[3px]");
    // Oś dat bez mono
    expect(screen.getByText("17.11").parentElement).toHaveClass("text-[11px]", "tabular-nums");
  });

  it("zaznaczony słupek ma pierścień w style, a fokus klawiatury osobny obrys", () => {
    render(
      <SleepCard sleepLogs={SEN} today="2026-11-17" goalMin={480} clock="24" />,
    );
    const slupek = screen.getByLabelText("17.11 · 7:12");
    expect(slupek).toHaveClass(
      "focus-visible:outline-solid",
      "focus-visible:outline-2",
      "focus-visible:outline-offset-2",
      "focus-visible:outline-ring",
    );
    expect(slupek.style.boxShadow).toBe("");
    fireEvent.mouseEnter(slupek);
    expect(slupek.style.boxShadow).toContain("var(--foreground)");
    // Dymek .pop: data pogrubiona, czas w drugiej linii
    expect(screen.getByText("wt 17.11", { selector: "[role=tooltip] *" })).toHaveClass("font-semibold");
    expect(
      screen.getByText("7:12 h snu · 48 min do celu", { selector: "[role=tooltip] *" }),
    ).toHaveClass("text-muted-foreground");
  });

  it("słupek z wpisem dostaje fokus i pokazuje dymek", () => {
    render(
      <SleepCard sleepLogs={SEN} today="2026-11-17" goalMin={480} clock="24" />,
    );
    const slupek = screen.getByLabelText("17.11 · 7:12");
    expect(slupek).toHaveAttribute("tabindex", "0");
    act(() => slupek.focus());
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "wt 17.11 · 7:12 h snu · 48 min do celu",
    );
  });

  it("brak do celu ≥ 60 min w formacie h:mm", () => {
    const krotki: SleepLog[] = [
      { date: "2026-11-17", sleptAt: "00:30", wokeAt: "07:25", wakeups: null, feeling: null, tags: [], note: null },
    ];
    render(
      <SleepCard sleepLogs={krotki} today="2026-11-17" goalMin={480} clock="24" />,
    );
    fireEvent.mouseEnter(screen.getByLabelText("17.11 · 6:55"));
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "wt 17.11 · 6:55 h snu · 1:05 h do celu",
    );
  });

  it("dzień tygodnia liczony od daty (nd na koniec tygodnia)", () => {
    const niedziela: SleepLog[] = [
      { date: "2026-11-15", sleptAt: "23:00", wokeAt: "07:00", wakeups: null, feeling: null, tags: [], note: null },
    ];
    render(
      <SleepCard sleepLogs={niedziela} today="2026-11-17" goalMin={480} clock="24" />,
    );
    fireEvent.mouseEnter(screen.getByLabelText("15.11 · 8:00"));
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "nd 15.11 · 8:00 h snu · cel osiągnięty",
    );
  });
});

describe("SleepCard (Northwind)", () => {
  const karta = () => <SleepCard sleepLogs={SEN} today="2026-11-17" goalMin={480} clock="24" />;

  it("linia statusu: podpowiedź, a po najechaniu opis nocy", () => {
    render(karta());
    expect(screen.getByRole("status")).toHaveTextContent("Najedź na słupek, żeby zobaczyć noc.");
    fireEvent.mouseEnter(screen.getByLabelText("17.11 · 7:12"));
    expect(screen.getByRole("status")).toHaveTextContent("Noc na 17.11: 23:48 → 07:00 · 7:12 · 48 min do celu");
  });

  it("„Pory snu” mają statystyki zasypiania, wstawania i regularności", async () => {
    render(karta());
    await userEvent.click(screen.getByRole("radio", { name: "Pory snu" }));
    const lista = screen.getByRole("list", { name: "Statystyki snu" });
    expect(lista).toHaveTextContent("Średnio zasypiasz");
    expect(lista).toHaveTextContent("plan 23:00");
    expect(lista).toHaveTextContent("Średnio wstajesz");
    expect(lista).toHaveTextContent("Regularność");
  });

  it("bez wpisów: kreski zamiast liczb, bez NaN", async () => {
    render(<SleepCard sleepLogs={[]} today="2026-11-17" goalMin={480} clock="24" />);
    expect(screen.getByRole("list", { name: "Statystyki snu" })).not.toHaveTextContent("NaN");
    await userEvent.click(screen.getByRole("radio", { name: "Pory snu" }));
    expect(screen.getByRole("list", { name: "Statystyki snu" })).not.toHaveTextContent("NaN");
  });
  it("NWHabits: przełączniki w nagłówku, statystyki w pasku #fafafa, „Ostatnia noc” biała z ramką", () => {
    render(
      <SleepCard sleepLogs={SEN} today="2026-11-17" goalMin={480} clock="24" />,
    );
    const naglowek = screen.getByRole("heading", { name: "Sen" }).parentElement!;
    expect(naglowek).toContainElement(screen.getByRole("radiogroup", { name: "Widok snu" }));
    expect(naglowek).toContainElement(screen.getByRole("radiogroup", { name: "Zakres snu" }));
    // Widok przed zakresem, jak w makiecie
    expect(
      screen.getByRole("radiogroup", { name: "Widok snu" }).compareDocumentPosition(screen.getByRole("radiogroup", { name: "Zakres snu" })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const statystyki = screen.getByRole("list", { name: "Statystyki snu" });
    expect(statystyki).toHaveClass("bg-[#fafafa]", "border-y", "border-black/[.07]");
    expect(screen.getByText("Średnio")).toHaveClass("text-[13px]", "font-medium", "text-[#52525b]");
    expect(screen.getByText("Średnio").nextElementSibling).toHaveClass("text-2xl");
    const noc = screen.getByText("Ostatnia noc · 16/17.11").closest("div")!;
    expect(noc).toHaveClass("bg-[#fafafa]", "border", "border-black/[.07]");
    expect(noc.firstElementChild).toHaveClass("bg-brand-soft");
  });
});
