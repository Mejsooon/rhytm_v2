import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { push, replace, createGymSession, saveRun } = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  createGymSession: vi.fn(),
  saveRun: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("./actions", () => ({
  createGymSession,
  deleteSession: vi.fn(),
  skipTemplateOccurrence: vi.fn(),
  saveRun,
}));

import { daneSportu, SESJA_PUSH, SZABLON_PUSH } from "./sport-test-data";
import { SportView } from "./sport-view";

const BIEG = "a1000000-0000-4000-8000-000000000015";
const telefon = () => screen.getByTestId("m-sport");

// Udajemy szerokość telefonu dla matchMedia (jsdom jej nie ma)
function ustawTelefon(tel: boolean) {
  window.matchMedia = vi
    .fn()
    .mockReturnValue({ matches: tel }) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  vi.clearAllMocks();
  createGymSession.mockResolvedValue({ ok: true, id: "nowa-sesja" });
  saveRun.mockResolvedValue({ ok: true });
});
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("SportView na telefonie", () => {
  it("oba układy w DOM, przełączane klasami 800 px", () => {
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    expect(telefon().className).toContain("min-[800px]:hidden");
    expect(screen.getByTestId("web-sport").className).toContain(
      "max-[799px]:hidden",
    );
  });

  const dodaj = async () => {
    render(<SportView data={daneSportu()} selectedKey={null} newGym={null} />);
    await userEvent.click(within(telefon()).getByRole("button", { name: "Dodaj trening" }));
    return screen.getByRole("dialog", { name: "Dodaj trening" });
  };

  it("„+” → „Bieg” przechodzi na adres nowego biegu (ten sam co web)", async () => {
    const arkusz = await dodaj();
    await userEvent.click(within(arkusz).getByRole("button", { name: /^Bieg/ }));
    expect(push).toHaveBeenCalledWith(
      expect.stringMatching(/^\/sport\?miesiac=2026-11&nowy=bieg&data=2026-11-17&godzina=\d\d:\d\d$/),
      { scroll: false },
    );
  });

  it("czip szablonu dziś startuje trening z tym szablonem (MNSportAdd → MNGym)", async () => {
    const arkusz = await dodaj();
    await userEvent.click(within(arkusz).getByRole("button", { name: "Push" }));
    await waitFor(() => expect(createGymSession).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-17", templateId: SZABLON_PUSH })));
    expect(push).toHaveBeenCalledWith("/sport/trening/nowa-sesja");
  });

  it("„Zaplanuj trening” otwiera planowanie i nie startuje treningu", async () => {
    const arkusz = await dodaj();
    await userEvent.click(within(arkusz).getByRole("button", { name: /^Zaplanuj trening/ }));
    expect(screen.getByRole("dialog", { name: "Zaplanuj trening na siłowni" })).toBeInTheDocument();
    expect(createGymSession).not.toHaveBeenCalled();
  });

  it("„Inny sport” otwiera okno aktywności", async () => {
    const arkusz = await dodaj();
    await userEvent.click(within(arkusz).getByRole("button", { name: /^Inny sport/ }));
    expect(screen.queryByRole("dialog", { name: "Dodaj trening" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: /aktywno|inny sport/i })).toBeInTheDocument();
  });

  it("?wybrany= innej aktywności otwiera jej okno raz i czyści adres", () => {
    ustawTelefon(true);
    const dane = daneSportu();
    const tenis = { ...dane.items[1], kind: "other" as const, title: "Tenis", runKind: null };
    render(<SportView data={{ ...dane, items: [tenis], recent: [tenis] }} selectedKey={tenis.key} newGym={null} />);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", { scroll: false });
    expect(screen.getByRole("dialog", { name: /aktywno/i })).toBeInTheDocument();
  });

  it("?nowy=bieg poniżej 800 px otwiera arkusz MRunNew zamiast okna web", async () => {
    ustawTelefon(true);
    render(
      <SportView
        data={daneSportu()}
        selectedKey={null}
        newGym={null}
        newRun={{ date: "2026-11-17", start: "16:00" }}
      />,
    );
    const okno = screen.getByRole("dialog", { name: "Nowy bieg" });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(within(okno).getByRole("button", { name: "Zapisz" })).toBeVisible();
    expect(
      within(okno).queryByRole("button", { name: "Zapisz bieg" }),
    ).not.toBeInTheDocument();
    expect(window.matchMedia).toHaveBeenCalledWith("(max-width: 799px)");

    // Anuluj czyści adres (miesiąc zostaje) i chowa arkusz
    await userEvent.click(within(okno).getByRole("button", { name: "Anuluj" }));
    expect(replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", {
      scroll: false,
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("?bieg={id} poniżej 800 px: arkusz edycji z danymi biegu", () => {
    ustawTelefon(true);
    render(
      <SportView
        data={daneSportu()}
        selectedKey={null}
        newGym={null}
        runId={BIEG}
      />,
    );
    const okno = screen.getByRole("dialog", { name: "Edytuj bieg" });
    expect(
      within(okno).getByRole("textbox", { name: "Dystans (km)" }),
    ).toHaveValue("12,0");
  });

  it("od 800 px ten sam adres otwiera okno web", () => {
    ustawTelefon(false);
    render(
      <SportView
        data={daneSportu()}
        selectedKey={null}
        newGym={null}
        newRun={{ date: "2026-11-17", start: "16:00" }}
      />,
    );
    const okno = screen.getByRole("dialog", { name: "Nowy bieg" });
    expect(
      within(okno).getByRole("button", { name: "Zapisz bieg" }),
    ).toBeInTheDocument();
  });

  it("?wybrany=s:{bieg} na telefonie otwiera arkusz tego biegu (adres ?bieg=)", () => {
    ustawTelefon(true);
    const PLAN = "a1000000-0000-4000-8000-000000000017";
    render(
      <SportView data={daneSportu()} selectedKey={`s:${PLAN}`} newGym={null} />,
    );
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(
      `/sport?miesiac=2026-11&bieg=${PLAN}`,
      {
        scroll: false,
      },
    );
  });

  it("?wybrany=s:{siłownia} na telefonie przechodzi do ekranu treningu", () => {
    ustawTelefon(true);
    render(
      <SportView
        data={daneSportu()}
        selectedKey={`s:${SESJA_PUSH}`}
        newGym={null}
      />,
    );
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(`/sport/trening/${SESJA_PUSH}`);
  });

  it("?wybrany=t:{szablon}:{dzień} na telefonie startuje to wystąpienie i czyści adres", async () => {
    ustawTelefon(true);
    render(
      <SportView
        data={daneSportu()}
        selectedKey={`t:${SZABLON_PUSH}:2026-11-19`}
        newGym={null}
      />,
    );
    expect(replace).toHaveBeenCalledWith("/sport?miesiac=2026-11", {
      scroll: false,
    });
    expect(createGymSession).toHaveBeenCalledTimes(1);
    expect(createGymSession).toHaveBeenCalledWith({
      date: "2026-11-19",
      start: "15:00",
      templateId: SZABLON_PUSH,
    });
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/sport/trening/nowa-sesja"),
    );
  });

  it("?wybrany= od 800 px zostaje dymkiem na webie (bez nawigacji)", () => {
    ustawTelefon(false);
    render(
      <SportView
        data={daneSportu()}
        selectedKey={`s:${SESJA_PUSH}`}
        newGym={null}
      />,
    );
    expect(replace).not.toHaveBeenCalled();
    expect(createGymSession).not.toHaveBeenCalled();
  });

  it("ten sam ?wybrany= po zniknięciu z adresu działa ponownie (Activity)", () => {
    ustawTelefon(true);
    const dane = daneSportu();
    const klucz = `s:${SESJA_PUSH}`;
    const { rerender } = render(
      <SportView data={dane} selectedKey={klucz} newGym={null} />,
    );
    rerender(<SportView data={dane} selectedKey={null} newGym={null} />);
    rerender(<SportView data={dane} selectedKey={klucz} newGym={null} />);
    expect(replace).toHaveBeenCalledTimes(2);
  });

  it("telefon wraca na bieżący miesiąc po zamknięciu biegu i innej aktywności z innego miesiąca", async () => {
    ustawTelefon(true);
    const dane = daneSportu({ month: "2026-09" });
    const { unmount } = render(<SportView data={dane} selectedKey={null} newGym={null} runId={BIEG} />);
    await userEvent.click(within(screen.getByRole("dialog", { name: "Edytuj bieg" })).getByRole("button", { name: "Anuluj" }));
    expect(replace).toHaveBeenLastCalledWith("/sport?miesiac=2026-11", { scroll: false });
    unmount();

    const tenis = { ...dane.items[1], kind: "other" as const, title: "Tenis", runKind: null };
    render(<SportView data={{ ...dane, items: [tenis], recent: [tenis] }} selectedKey={tenis.key} newGym={null} />);
    expect(replace).toHaveBeenLastCalledWith("/sport?miesiac=2026-11", { scroll: false });
  });
});
