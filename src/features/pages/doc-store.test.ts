import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { savePageBody, updatePage, toastError } = vi.hoisted(() => ({ savePageBody: vi.fn(), updatePage: vi.fn(), toastError: vi.fn() }));
vi.mock("./doc-actions", () => ({ savePageBody, updatePage }));
vi.mock("./actions", () => ({ setFavorite: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import type { DocBlock } from "./doc-model";
import { createDocStore } from "./doc-store";
import type { LoadedPage } from "./load-page";
import { BLAD_ZAPISU } from "./messages";

const doc = (text: string, ...refs: string[]): DocBlock[] => [
  { id: "a", type: "paragraph", content: [{ type: "text", text, styles: {} }] },
  ...refs.map((ref) => ({ id: ref, type: "database", props: { ref } })),
];
const dane = (tresc: DocBlock[], version = 1): LoadedPage => ({
  page: { id: "p1", title: "Dom", icon: "", color: "#71717a", favorite: false, cover: null, narrow: false, parent: null, rowId: null },
  doc: tresc,
  version,
  databases: [],
  subpages: [],
  today: "2026-12-16",
});
const teksty = () => savePageBody.mock.calls.map(([, d, wersja]) => [(d as { content: { text: string }[] }[])[0].content[0].text, wersja]);

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  vi.stubGlobal("window", { dispatchEvent: vi.fn() });
  let wersja = 1;
  savePageBody.mockImplementation(async () => ({ ok: true, version: ++wersja }));
  updatePage.mockResolvedValue({ ok: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createDocStore", () => {
  it("zapisuje raz, 600 ms po ostatnim znaku, i podaje następną wersję", async () => {
    const s = createDocStore(dane(doc("x")), async () => {});
    s.setDoc(doc("xa"));
    await vi.advanceTimersByTimeAsync(300);
    s.setDoc(doc("xab"));
    expect(s.get().status).toBe("saving");
    await vi.advanceTimersByTimeAsync(600);
    expect(teksty()).toEqual([["xab", 1]]);
    expect(s.get().status).toBe("saved");
    s.setDoc(doc("xabc"));
    await vi.advanceTimersByTimeAsync(600);
    expect(teksty()[1]).toEqual(["xabc", 2]);
  });

  it("czeka, aż nowa baza powstanie, i mówi, które odnośniki zniknęły i wróciły", async () => {
    let gotowe = () => {};
    const s = createDocStore(dane(doc("x", "b1")), () => new Promise<void>((ok) => (gotowe = ok)));
    s.setDoc(doc("x"));
    await vi.advanceTimersByTimeAsync(600);
    expect(savePageBody).not.toHaveBeenCalled();
    gotowe();
    await vi.advanceTimersByTimeAsync(0);
    expect(savePageBody.mock.calls[0].slice(3)).toEqual([["b1"], []]);
    s.setDoc(doc("x", "b1"));
    await vi.advanceTimersByTimeAsync(600);
    gotowe();
    await vi.advanceTimersByTimeAsync(0);
    expect(savePageBody.mock.calls[1].slice(3)).toEqual([[], ["b1"]]);
  });

  it("zerwany zapis idzie jeszcze raz z tą samą wersją, zanim pójdzie nowsza treść", async () => {
    savePageBody.mockRejectedValueOnce(new Error("sieć"));
    const s = createDocStore(dane(doc("x")), async () => {});
    s.setDoc(doc("a"));
    await vi.advanceTimersByTimeAsync(600);
    expect(s.get().status).toBe("error");
    expect(s.unsaved()).toBe(true);
    s.setDoc(doc("ab"));
    await vi.advanceTimersByTimeAsync(600);
    expect(teksty()).toEqual([["a", 1], ["a", 1], ["ab", 2]]);
    expect(s.get().status).toBe("saved");
    expect(s.unsaved()).toBe(false);
  });

  it("baza wstawiona i cofnięta przed zapisem idzie do Kosza", async () => {
    const s = createDocStore(dane(doc("x")), async () => {});
    s.setDoc(doc("x", "b1"));
    await vi.advanceTimersByTimeAsync(100);
    s.setDoc(doc("x"));
    await vi.advanceTimersByTimeAsync(600);
    expect(savePageBody.mock.calls[0].slice(3)).toEqual([["b1"], []]);
  });

  it("nieudany tytuł zapisuje się ponownie, choć treść tuż po nim przeszła", async () => {
    updatePage.mockRejectedValueOnce(new Error("sieć"));
    const s = createDocStore(dane(doc("x")), async () => {});
    s.setPage({ title: "Nowy dom" });
    s.setDoc(doc("xa"));
    await vi.advanceTimersByTimeAsync(600);
    expect(savePageBody).toHaveBeenCalledTimes(1);
    expect(s.get().status).toBe("error");
    await vi.advanceTimersByTimeAsync(5000);
    expect(updatePage).toHaveBeenCalledTimes(2);
    expect(s.get().status).toBe("saved");
  });

  it("konflikt z drugą kartą: tekst zostaje na ekranie, a kolejne zapisy już nie idą", async () => {
    savePageBody.mockResolvedValue({ ok: false, message: "Ta strona zmieniła się w innej karcie.", code: "conflict" });
    const s = createDocStore(dane(doc("x")), async () => {});
    s.setDoc(doc("moje"));
    await vi.advanceTimersByTimeAsync(600);
    s.setDoc(doc("moje 2"));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(savePageBody).toHaveBeenCalledTimes(1);
    expect(s.get()).toMatchObject({ status: "error", doc: doc("moje 2") });
    // Dane z drugiej karty nie podmieniają niezapisanego tekstu
    s.adopt(dane(doc("cudze"), 5));
    expect(s.get().doc).toEqual(doc("moje 2"));
  });

  it("za długa treść nie ponawia się sama, ale krótsza już tak", async () => {
    savePageBody.mockResolvedValueOnce({ ok: false, message: "Strona jest za długa." });
    const s = createDocStore(dane(doc("x")), async () => {});
    s.setDoc(doc("za długo"));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(savePageBody).toHaveBeenCalledTimes(1);
    expect(s.get().status).toBe("error");
    s.setDoc(doc("ok"));
    await vi.advanceTimersByTimeAsync(600);
    expect(s.get().status).toBe("saved");
  });

  it("nowa treść z serwera zakłada edytor od nowa, a własna zapisana i spóźniona odpowiedź nie", async () => {
    const s = createDocStore(dane(doc("x")), async () => {});
    s.setDoc(doc("moje"));
    await vi.advanceTimersByTimeAsync(600);
    s.adopt(dane(doc("x"), 1));
    s.adopt(dane(doc("moje"), 2));
    expect(s.get().start.nr).toBe(0);
    s.adopt(dane(doc("cudze"), 3));
    expect(s.get()).toMatchObject({ start: { nr: 1, doc: doc("cudze") }, doc: doc("cudze") });
  });

  it("nieudany tytuł wraca do kolejki i nie nadpisuje nowszego", async () => {
    updatePage.mockResolvedValueOnce({ ok: false, message: BLAD_ZAPISU });
    const s = createDocStore(dane(doc("x")), async () => {});
    s.setPage({ title: "Dom 1" });
    await vi.advanceTimersByTimeAsync(600);
    s.setPage({ title: "Dom 2" });
    await vi.advanceTimersByTimeAsync(600);
    expect(updatePage.mock.calls.map(([, p]) => p)).toEqual([{ title: "Dom 1" }, { title: "Dom 2" }]);
    expect(s.get()).toMatchObject({ status: "saved", page: { title: "Dom 2" } });
  });
});
