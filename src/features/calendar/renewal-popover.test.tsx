import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { RenewalItem } from "./load-calendar";
import { RenewalPopover } from "./renewal-popover";

const NETFLIX: RenewalItem = {
  key: "f-ren:r1:2026-11-21",
  fieldId: "f-ren",
  pageId: "p1",
  pageTitle: "Subscriptions",
  rowId: "r1",
  date: "2026-11-21",
  next: "2026-12-21",
  title: "Netflix",
  amount: 43,
  cycle: "month",
  categoryName: "Kategoria",
  categoryLabel: "Rozrywka",
};

function makeAnchor() {
  const el = document.createElement("button");
  el.textContent = "Netflix · 43,00 zł";
  document.body.appendChild(el);
  return el;
}

describe("RenewalPopover", () => {
  it("shows the content from the CMCalendar mockup (open=renewal)", () => {
    render(
      <RenewalPopover
        item={NETFLIX}
        anchor={makeAnchor()}
        today="2026-11-15"
        currency="zł"
        onClose={() => {}}
      />,
    );
    const popover = screen.getByRole("dialog", { name: "Odnowienie Netflix" });
    expect(popover).toHaveTextContent("Odnowienie");
    expect(popover).toHaveTextContent("sobota, 21 listopada");
    expect(popover).toHaveTextContent("Kwota43,00 zł");
    expect(popover).toHaveTextContent("Cyklco miesiąc");
    expect(popover).toHaveTextContent("Następne odnowienie21 grudnia");
    expect(popover).toHaveTextContent("KategoriaRozrywka");
    expect(popover).toHaveTextContent(
      "Odnowienia pochodzą z modułu Pieniądze — w kalendarzu tylko je widać.",
    );
    expect(
      screen.getByRole("link", { name: "Otwórz w Subskrypcjach" }),
    ).toHaveAttribute("href", "/strony/p1");
  });

  it("the amount in the profile currency", () => {
    render(<RenewalPopover item={NETFLIX} anchor={makeAnchor()} today="2026-11-15" currency="€" onClose={() => {}} />);
    expect(screen.getByRole("dialog", { name: "Odnowienie Netflix" })).toHaveTextContent("Kwota43,00 €");
  });

  it("tomorrow: \"jutro, sob. 21 listopada\"; \"Ukryj odnowienia\" calls onHide", async () => {
    const onHide = vi.fn();
    render(
      <RenewalPopover
        item={NETFLIX}
        anchor={makeAnchor()}
        today="2026-11-20"
        currency="zł"
        onClose={() => {}}
        onHide={onHide}
      />,
    );
    expect(screen.getByRole("dialog", { name: "Odnowienie Netflix" })).toHaveTextContent("jutro, sob. 21 listopada");
    await userEvent.click(screen.getByRole("button", { name: "Ukryj odnowienia" }));
    expect(onHide).toHaveBeenCalled();
  });

  it("dashes without an amount and a category; a yearly cycle", () => {
    render(
      <RenewalPopover
        item={{
          ...NETFLIX,
          amount: null,
          categoryLabel: null,
          cycle: "year",
          next: "2027-11-21",
        }}
        anchor={makeAnchor()}
        today="2026-11-25"
        currency="zł"
        onClose={() => {}}
      />,
    );
    const popover = screen.getByRole("dialog", { name: "Odnowienie Netflix" });
    expect(popover).toHaveTextContent("Kwota—");
    expect(popover).toHaveTextContent("Kategoria—");
    expect(popover).toHaveTextContent("Cyklco rok");
  });

  it.each(["Zamknij", "Esc"])("%s closes the popover", async (method) => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <RenewalPopover
        item={NETFLIX}
        anchor={makeAnchor()}
        today="2026-11-15"
        currency="zł"
        onClose={onClose}
      />,
    );
    expect(onClose).not.toHaveBeenCalled();
    if (method === "Zamknij")
      await user.click(screen.getByRole("button", { name: "Zamknij" }));
    else await user.keyboard("{Escape}");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("Esc returns the focus to the renewal entry", async () => {
    const user = userEvent.setup();
    const anchor = makeAnchor();
    const { rerender } = render(
      <RenewalPopover item={NETFLIX} anchor={anchor} today="2026-11-15" currency="zł" onClose={() => {}} />,
    );
    await user.keyboard("{Escape}");
    // The parent unmounts the popover after onClose
    rerender(<></>);
    await waitFor(() => expect(anchor).toHaveFocus());
  });

  it("closes itself when the anchor is not in the DOM", async () => {
    const onClose = vi.fn();
    render(
      <RenewalPopover
        item={NETFLIX}
        anchor={document.createElement("button")}
        today="2026-11-15"
        currency="zł"
        onClose={onClose}
      />,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
