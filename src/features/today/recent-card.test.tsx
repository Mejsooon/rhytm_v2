import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RecentCard } from "./recent-card";
import type { FeedItem } from "./model";

const wpisy: FeedItem[] = [
  { key: "1", kind: "block", status: "running", title: "Bieg 10 km", detail: "W toku", when: "teraz" },
  { key: "2", kind: "block", status: "skipped", title: "Rozciąganie", detail: "Pominięty", when: "9 h" },
  { key: "3", kind: "sleep", status: null, title: "Sen 7:40", detail: "Zaśnięcie 23:10 · pobudka 06:50", when: "10 h" },
];

describe("RecentCard", () => {
  it("nagłówek karty ma odstępy z NWToday, a link kolor marki", () => {
    render(<RecentCard items={wpisy} />);
    const link = screen.getByRole("link", { name: "Wszystko" });
    expect(link).toHaveClass("text-brand-foreground");
    expect(link.parentElement).toHaveClass("px-5", "pt-5", "pb-1");
  });

  it("pokazuje wpisy z czasem i szczegółem oraz link „Wszystko” do powiadomień", () => {
    render(<RecentCard items={wpisy} />);
    expect(screen.getByRole("heading", { name: "Ostatnio" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((l) => l.textContent)).toEqual([
      "Bieg 10 kmterazW toku",
      "Rozciąganie9 hPominięty",
      "Sen 7:4010 hZaśnięcie 23:10 · pobudka 06:50",
    ]);
    expect(screen.getByRole("link", { name: "Wszystko" })).toHaveAttribute("href", "/powiadomienia");
  });

  it("pominięty blok ma czerwoną ikonę, zrobiony zieloną", () => {
    render(
      <RecentCard items={[wpisy[1], { ...wpisy[0], key: "4", status: "done", title: "Zrobiony", detail: "Zakończony", when: "2 h" }]} />,
    );
    const ikony = screen.getAllByRole("listitem").map((l) => l.firstElementChild!);
    expect(ikony[0]).toHaveClass("bg-destructive-soft");
    expect(ikony[1]).toHaveClass("bg-success-soft");
  });

  it("bez wpisów: pusty stan", () => {
    render(<RecentCard items={[]} />);
    expect(screen.getByText("Nic się jeszcze nie wydarzyło")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});
