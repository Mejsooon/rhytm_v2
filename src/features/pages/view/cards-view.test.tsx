import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({}));

import { visibleTree } from "../page-model";
import { stronyInternetowe } from "../test-data";
import { usePageStore } from "../use-page-store";
import { CardsView } from "./cards-view";

const onOpen = vi.fn();
const onAdd = vi.fn();
beforeEach(() => void vi.clearAllMocks());
function Ekran({ dane }: { dane: ReturnType<typeof stronyInternetowe> }) {
  const store = usePageStore(dane);
  const tree = visibleTree(store.fields, store.rows, { query: "", filters: [], sort: [], expanded: new Set(), today: store.today });
  return <CardsView store={store} tree={tree} onOpen={onOpen} onAdd={onAdd} />;
}

it("klik w nazwę otwiera wiersz, a „Dodaj wiersz” dodaje", async () => {
  render(<Ekran dane={stronyInternetowe()} />);
  await userEvent.click(screen.getByRole("button", { name: "Mobbin" }));
  expect(onOpen).toHaveBeenCalledWith("r1");
  await userEvent.click(screen.getByRole("button", { name: "Dodaj wiersz" }));
  expect(onAdd).toHaveBeenCalled();
});

it("linkiem jest tylko adres http i https", () => {
  const dane = stronyInternetowe();
  const rows = dane.blocks[0].rows;
  rows[1].values.url = "http://mobbin.com/x";
  rows[2].values.url = "javascript:alert(1)";
  delete rows[3].values.url;
  render(<Ekran dane={dane} />);
  expect(screen.getAllByRole("link").map((a) => a.getAttribute("href")).slice(0, 3)).toEqual(["https://tryhackme.com/", "http://mobbin.com/x", "https://hackthebox.com/"]);
  expect(screen.getByRole("link", { name: "mobbin.com/x" })).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.getByText("javascript:alert(1)")).toBeInTheDocument();
});

it("pokazuje 200 kart, a „Pokaż więcej” dokłada resztę i przenosi fokus na pierwszą z nich", async () => {
  const dane = stronyInternetowe();
  const b = dane.blocks[0];
  b.rows = Array.from({ length: 230 }, (_, i) => ({ ...b.rows[0], id: `w${i}`, position: i, values: { name: `Wiersz ${i}` } }));
  render(<Ekran dane={dane} />);
  expect(screen.getAllByRole("article")).toHaveLength(200);
  await userEvent.click(screen.getByRole("button", { name: "Pokaż więcej (30)" }));
  expect(screen.getAllByRole("article")).toHaveLength(230);
  expect(screen.getByRole("button", { name: "Wiersz 200" })).toHaveFocus();
  expect(screen.queryByRole("button", { name: /Pokaż więcej/ })).toBeNull();
});
