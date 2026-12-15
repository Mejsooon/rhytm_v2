"use client";

// Treść wiersza (CMPageRow: .bk*): tekst, nagłówek, zadanie, zdjęcie i link. Blok dodasz przyciskami na dole, „+” przy bloku
// albo „/” w pustym tekście; Enter dodaje następny, Backspace w pustym usuwa.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ClipboardEvent, type KeyboardEvent } from "react";
import { ExternalLink, Image as ImageIcon, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { fetchLinkTitles, signImages } from "../actions";
import { bodyBytes, isLink, linkDomain, linkHref, MAX_BLOCKS, MAX_BLOCK_TEXT, MAX_BODY_BYTES, splitText, type PageRow, type RowBlock } from "../page-model";
import { IMAGE_ACCEPT, rowImageError, uploadRowImage } from "../row-images";
import type { PageStore } from "../use-page-store";
import { Favicon } from "./parts";

export const LBL = "block font-mono text-[11px] leading-5 tracking-[.07em] text-[#6b6b73] uppercase";
export const CHIP =
  "inline-flex h-[30px] max-w-full cursor-pointer items-center gap-1.5 rounded-[6px] border border-black/10 bg-white px-2.5 text-sm font-normal text-[#3f3f46] shadow-[0_1px_2px_rgba(0,0,0,.05)] outline-none hover:bg-[#f6f6f6] hover:text-[#3f3f46] focus-visible:ring-2 focus-visible:ring-[#3f7350]";
const IKONA =
  "grid size-[26px] cursor-pointer place-items-center rounded-[6px] text-[#6b6b73] outline-none hover:bg-black/[.06] hover:text-[#18181b] focus-visible:ring-2 focus-visible:ring-[#3f7350]";

const RODZAJE: { t: RowBlock["t"]; nazwa: string }[] = [
  { t: "text", nazwa: "Tekst" },
  { t: "h", nazwa: "Nagłówek" },
  { t: "todo", nazwa: "Zadanie" },
  { t: "img", nazwa: "Zdjęcie" },
  { t: "link", nazwa: "Link" },
];
const PODPOWIEDZ: Partial<Record<RowBlock["t"], string>> = { text: "Pisz albo wciśnij „/”", h: "Nagłówek", todo: "Co jest do zrobienia" };

const zaDuzo = () => void toast.error(`Wiersz mieści najwyżej ${MAX_BLOCKS} bloków i około ${MAX_BODY_BYTES / 1000} tys. znaków. Skróć treść albo pisz dalej w innym wierszu.`, { id: "strony-blok" });

// Zmiana, po której treść nie zmieściłaby się w bazie, nie wchodzi, bo zablokowałaby zapis całej reszty. Skracać można zawsze.
function zmienTresc(setBody: PageStore["setBody"], rowId: string, zmiana: (body: RowBlock[]) => RowBlock[]) {
  setBody(rowId, (body) => {
    const nowa = zmiana(body);
    const bajty = bodyBytes(nowa);
    if ((nowa.length <= MAX_BLOCKS || nowa.length <= body.length) && (bajty <= MAX_BODY_BYTES || bajty <= bodyBytes(body))) return nowa;
    zaDuzo();
    return body;
  });
}

// Bloki, których zdjęcie się wgrywa. Poza Reactem, bo wgrywanie trwa dalej po zmianie wiersza i zamknięciu panelu.
let wgrywane: ReadonlySet<string> = new Set();
const sluchacze = new Set<() => void>();
function ustawWgrywane(id: string, trwa: boolean) {
  wgrywane = new Set(trwa ? [...wgrywane, id] : [...wgrywane].filter((x) => x !== id));
  sluchacze.forEach((f) => f());
}
const sluchaj = (f: () => void) => {
  sluchacze.add(f);
  return () => void sluchacze.delete(f);
};

// Wybrane, wklejone albo upuszczone zdjęcia: do pustego bloku `za`, a inaczej w nowych blokach pod nim (null = na końcu)
export function addImages(setBody: PageStore["setBody"], rowId: string, files: File[], za: string | null) {
  for (const file of files) {
    const message = rowImageError(file);
    if (message) {
      toast.error(message, { id: "strony-blok" });
      continue;
    }
    let id = "";
    setBody(rowId, (body) => {
      const i = body.findIndex((b) => b.id === za);
      if (body[i]?.t === "img" && !body[i].path && !wgrywane.has(body[i].id)) {
        id = body[i].id;
        return body;
      }
      // Zapas na ścieżkę pliku, która dojdzie po wgraniu
      if (body.length >= MAX_BLOCKS || bodyBytes(body) > MAX_BODY_BYTES - 300) return body;
      id = crypto.randomUUID();
      return body.toSpliced(i < 0 ? body.length : i + 1, 0, { id, t: "img", v: "" });
    });
    if (!id) return zaDuzo();
    za = id;
    ustawWgrywane(id, true);
    void uploadRowImage(file).then((w) => {
      if (w.ok) zmienTresc(setBody, rowId, (body) => body.map((b) => (b.id === id ? { ...b, path: w.path } : b)));
      else toast.error(w.message, { id: "strony-blok" });
      ustawWgrywane(id, false);
    });
  }
}

// Podpisane adresy zdjęć (ważne godzinę): undefined = wczytuje się, null = nie udało się
function useImageUrls(paths: string[]) {
  const [adresy, setAdresy] = useState<Record<string, string | null | undefined>>({});
  const poproszone = useRef(new Set<string>());
  const ponowione = useRef(new Set<string>());
  function podpisz(lista: string[]) {
    void signImages(lista)
      .catch(() => null)
      .then((w) => setAdresy((a) => ({ ...a, ...Object.fromEntries(lista.map((p) => [p, (w?.ok && w.urls[p]) || null])) })));
  }

  const klucz = paths.join("|");
  useEffect(() => {
    const nowe = klucz.split("|").filter((p) => p && !poproszone.current.has(p));
    if (!nowe.length) return;
    nowe.forEach((p) => poproszone.current.add(p));
    podpisz(nowe);
  }, [klucz]);

  return {
    adresy,
    // Adres mógł wygasnąć: jedna próba z nowym, drugi błąd z rzędu już zostaje
    blad(path: string) {
      const drugi = ponowione.current.has(path);
      setAdresy((a) => ({ ...a, [path]: drugi ? null : undefined }));
      if (drugi) return;
      ponowione.current.add(path);
      podpisz([path]);
    },
    wczytane: (path: string) => void ponowione.current.delete(path),
  };
}

// Użyj z key={row.id}: menu i fokus należą do jednego wiersza
export function RowBody({ setBody, row }: { setBody: PageStore["setBody"]; row: PageRow }) {
  const { body } = row;
  const trwa = useSyncExternalStore(sluchaj, () => wgrywane, () => wgrywane);
  const { adresy, blad, wczytane } = useImageUrls(body.flatMap((b) => (b.path ? [b.path] : [])));

  // Menu rodzaju bloku: pod blokiem `id`; replace = „/”, czyli wybrany rodzaj zastępuje pusty blok
  const [menu, setMenu] = useState<{ id: string; replace: boolean } | null>(null);
  useLayoutEffect(() => () => setMenu(null), []);

  // Blok, który ma dostać fokus, gdy pojawi się na ekranie; „” = przycisk pustej treści
  const sekcja = useRef<HTMLElement>(null);
  const fokus = useRef<string | null>(null);
  useEffect(() => {
    if (fokus.current === null) return;
    const el = fokus.current
      ? sekcja.current?.querySelector(`[data-blok="${fokus.current}"]`)?.querySelector<HTMLElement>("textarea, input:not([aria-hidden]), a")
      : sekcja.current?.querySelector<HTMLElement>("[data-pusta]");
    if (!el) return;
    fokus.current = null;
    el.focus();
    if (el instanceof HTMLTextAreaElement) el.setSelectionRange(el.value.length, el.value.length);
  });

  const zmien = (id: string, patch: Partial<RowBlock>) => zmienTresc(setBody, row.id, (b) => b.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  function dodaj(t: RowBlock["t"], i: number, replace = false) {
    if (!replace && body.length >= MAX_BLOCKS) return zaDuzo();
    const b: RowBlock = { id: crypto.randomUUID(), t, v: "" };
    fokus.current = b.id;
    setMenu(null);
    zmienTresc(setBody, row.id, () => body.toSpliced(replace ? i : i + 1, replace ? 1 : 0, b));
  }
  function usun(i: number) {
    fokus.current = (body[i - 1] ?? body[i + 1])?.id ?? "";
    setMenu(null);
    setBody(row.id, body.toSpliced(i, 1));
  }
  function usunZCofnij(i: number) {
    const blok = body[i];
    usun(i);
    toast("Usunięto blok", { action: { label: "Cofnij", onClick: () => zmienTresc(setBody, row.id, (b) => (b.some((x) => x.id === blok.id) ? b : b.toSpliced(i, 0, blok))) } });
  }
  function klawisz(e: KeyboardEvent, b: RowBlock, i: number) {
    if (e.nativeEvent.isComposing) return;
    // Pole samo nie przyjmie więcej (maxLength), więc mówimy dlaczego
    const pole = e.currentTarget as HTMLTextAreaElement;
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && b.v.length >= MAX_BLOCK_TEXT && pole.selectionStart === pole.selectionEnd) {
      toast.error(`Blok mieści ${MAX_BLOCK_TEXT} znaków. Wciśnij Enter i pisz dalej w następnym.`, { id: "strony-blok" });
    }
    if (e.key === "/" && !b.v) {
      e.preventDefault();
      setMenu({ id: b.id, replace: true });
    } else if (e.key === "Enter" && !(e.shiftKey && b.t === "text")) {
      e.preventDefault();
      if (b.t === "todo" && !b.v) dodaj("text", i, true);
      else dodaj(b.t === "todo" ? "todo" : "text", i);
    } else if (e.key === "Backspace" && !b.v) {
      e.preventDefault();
      usun(i);
    }
  }
  // Za długi wklejany tekst dzieli się na kolejne bloki; mieszczący się wkleja przeglądarka
  function wklej(e: ClipboardEvent<HTMLTextAreaElement>, { id }: RowBlock) {
    const { value, selectionStart, selectionEnd } = e.currentTarget;
    const calosc = value.slice(0, selectionStart) + e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n") + value.slice(selectionEnd);
    if (calosc.length <= MAX_BLOCK_TEXT) return;
    e.preventDefault();
    const czesci = splitText(calosc);
    setBody(row.id, (stara) => {
      const i = stara.findIndex((x) => x.id === id);
      if (i < 0 || !czesci.length) return stara;
      const nowe = czesci.slice(0, MAX_BLOCKS - stara.length + 1).map((v, n): RowBlock => (n ? { id: crypto.randomUUID(), t: "text", v } : { ...stara[i], v }));
      let nowa = stara.toSpliced(i, 1, ...nowe);
      while (nowe.length && bodyBytes(nowa) > MAX_BODY_BYTES) {
        nowe.pop();
        nowa = nowe.length ? stara.toSpliced(i, 1, ...nowe) : stara;
      }
      if (nowe.length < czesci.length) {
        toast.error(`Tekst nie zmieścił się w całości: wiersz mieści ${MAX_BLOCKS} bloków i około ${MAX_BODY_BYTES / 1000} tys. znaków. Końcówkę wklej do innego wiersza.`, { id: "strony-blok" });
      }
      fokus.current = nowe.at(-1)?.id ?? id;
      return nowa;
    });
  }
  function klawiszLinku(e: KeyboardEvent, { id, v }: RowBlock, i: number) {
    if (e.key === "Backspace" && !v) {
      e.preventDefault();
      usun(i);
    }
    if (e.key !== "Enter") return;
    e.preventDefault();
    const adres = v.trim();
    if (!isLink(adres) || !linkHref(adres)) {
      toast.error("To nie wygląda na adres strony.", { id: "strony-blok" });
      return;
    }
    // `title`, choćby pusty, znaczy: adres zatwierdzony, widać kartę. Nazwę strony dopisuje serwer.
    fokus.current = id;
    zmien(id, { v: adres, title: "" });
    void fetchLinkTitles([adres])
      .catch(() => null)
      .then((w) => {
        const title = w?.ok && w.titles[0];
        if (title) zmienTresc(setBody, row.id, (b) => b.map((x) => (x.id === id && x.v === adres ? { ...x, title } : x)));
      });
  }

  return (
    <section ref={sekcja} aria-label="Treść" className="mt-5 flex flex-col gap-2.5 border-t border-black/[.07] pt-5">
      <span className={LBL}>Treść</span>
      {body.length > 0 && (
        <div className="flex flex-col gap-0.5">
          {body.map((b, i) => {
            const nazwa = `${RODZAJE.find((r) => r.t === b.t)!.nazwa} ${i + 1}`;
            const karta = b.t === "link" && b.title !== undefined;
            const adres = b.path ? adresy[b.path] : undefined;
            return (
              <div key={b.id} data-blok={b.id} className={cn("group/bk relative -mx-2 flex min-h-[34px] items-start gap-2.5 rounded-[6px] px-2", (b.t === "img" || b.t === "link") && "my-1.5")}>
                {b.t === "todo" && (
                  <Checkbox
                    checked={b.on === true}
                    aria-label={`${b.on ? "Odznacz" : "Odhacz"}: ${b.v || "zadanie"}`}
                    onCheckedChange={(on) => zmien(b.id, { on: on === true })}
                    className="relative mt-[9px] cursor-pointer border-[#8a8a86] shadow-none after:absolute after:-inset-1.5"
                  />
                )}
                {(b.t === "text" || b.t === "h" || b.t === "todo") && (
                  <textarea
                    // Przeglądarki bez field-sizing (Firefox): wysokość z długości tekstu; pozostałe pomijają rows
                    rows={b.v.split("\n").reduce((n, w) => n + Math.ceil((w.length || 1) / 60), 0)}
                    aria-label={nazwa}
                    placeholder={PODPOWIEDZ[b.t]}
                    value={b.v}
                    onChange={(e) => zmien(b.id, { v: e.target.value })}
                    maxLength={MAX_BLOCK_TEXT}
                    onPaste={(e) => wklej(e, b)}
                    onKeyDown={(e) => klawisz(e, b, i)}
                    className={cn(
                      "field-sizing-content min-w-0 flex-1 resize-none bg-transparent py-[5px] pr-[60px] text-[15px] leading-6 text-[#18181b] outline-none placeholder:text-[#6b6b73]",
                      b.t === "h" && "pt-2.5 text-[18px] leading-6 font-semibold",
                      b.t === "todo" && b.on && "text-[#6b6b73] line-through",
                    )}
                  />
                )}

                {b.t === "img" && b.path && (
                  <figure className="m-0 min-w-0 flex-1">
                    {adres ? (
                      // eslint-disable-next-line @next/next/no-img-element -- podpisany adres z prywatnego bucketu
                      <img src={adres} alt={b.v} onError={() => blad(b.path!)} onLoad={() => wczytane(b.path!)} className="block w-full rounded-[8px]" />
                    ) : (
                      <span role="status" className="grid h-40 place-items-center rounded-[8px] bg-[#f4f4f5] text-[13px] text-[#6b6b73]">
                        {adres === null ? "Nie udało się wczytać zdjęcia." : "Wczytywanie zdjęcia…"}
                      </span>
                    )}
                    <input
                      aria-label={`Podpis zdjęcia ${i + 1}`}
                      placeholder="Dodaj podpis"
                      maxLength={MAX_BLOCK_TEXT}
                      value={b.v}
                      onChange={(e) => zmien(b.id, { v: e.target.value })}
                      className="h-[30px] w-full bg-transparent px-0.5 text-[13px] text-[#6b6b73] outline-none placeholder:text-[#6b6b73]"
                    />
                  </figure>
                )}
                {b.t === "img" && !b.path && trwa.has(b.id) && (
                  <span role="status" className="flex flex-1 flex-col items-center gap-1 rounded-[8px] border border-dashed border-[#c4c4cc] p-[22px] text-sm text-[#52525b]">
                    <ImageIcon aria-hidden="true" className="size-[18px] animate-pulse motion-reduce:animate-none" />
                    Wgrywanie zdjęcia…
                    <small className="text-[12.5px] text-[#6b6b73]">możesz w tym czasie przejść do innego wiersza</small>
                  </span>
                )}
                {b.t === "img" && !b.path && !trwa.has(b.id) && (
                  <label className="relative flex flex-1 cursor-pointer flex-col items-center gap-1 rounded-[8px] border border-dashed border-[#c4c4cc] p-[22px] text-sm text-[#52525b] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#3f7350] hover:bg-[#fafaf8]">
                    <ImageIcon aria-hidden="true" className="size-[18px]" />
                    <span>
                      <b className="font-medium text-[#2f5239]">Wybierz zdjęcie</b> albo przeciągnij je tutaj
                    </span>
                    <small className="text-[12.5px] text-[#6b6b73]">możesz też wkleić · do 5 MB</small>
                    <input
                      type="file"
                      accept={IMAGE_ACCEPT}
                      aria-label={nazwa}
                      onChange={(e) => {
                        addImages(setBody, row.id, [...(e.target.files ?? [])], b.id);
                        e.target.value = "";
                      }}
                      className="absolute size-px opacity-0"
                    />
                  </label>
                )}

                {karta && (
                  <a
                    href={linkHref(b.v) ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-[8px] border border-black/[.07] px-3.5 py-3 text-sm leading-5 text-[#18181b] no-underline outline-none hover:bg-[#fafaf8] hover:text-[#18181b] focus-visible:ring-2 focus-visible:ring-[#3f7350]"
                  >
                    <Favicon url={b.v} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <b className="truncate font-medium">{b.title || linkDomain(b.v)}</b>
                      <small className="truncate text-[12.5px] text-[#6b6b73]">{b.v}</small>
                    </span>
                    <ExternalLink aria-hidden="true" className="size-3.5 flex-none text-[#6b6b73]" />
                  </a>
                )}
                {b.t === "link" && !karta && (
                  <input
                    aria-label={nazwa}
                    placeholder="Wklej adres i Enter"
                    maxLength={2000}
                    value={b.v}
                    onChange={(e) => zmien(b.id, { v: e.target.value })}
                    onKeyDown={(e) => klawiszLinku(e, b, i)}
                    className="h-9 min-w-0 flex-1 rounded-[6px] border border-black/10 bg-white pr-[72px] pl-2.5 text-sm text-[#18181b] shadow-[0_1px_2px_rgba(0,0,0,.05)] outline-none placeholder:text-[#6b6b73] focus:outline-2 focus:outline-offset-1 focus:outline-[#3f7350]"
                  />
                )}

                {/* Za polem, żeby Tab szedł najpierw do treści bloku */}
                <span
                  className={cn(
                    "absolute top-1 right-1 z-[2] flex gap-0.5 rounded-[6px] bg-white opacity-0 group-focus-within/bk:opacity-100 group-hover/bk:opacity-100 pointer-coarse:opacity-100",
                    b.t === "img" && "top-3 right-5",
                    b.t === "link" && (karta ? "top-5 right-11" : "top-[5px] right-[13px]"),
                  )}
                >
                  <button
                    type="button"
                    aria-label={`Dodaj blok pod: ${i + 1}`}
                    title="Dodaj blok niżej"
                    aria-haspopup="menu"
                    aria-expanded={menu?.id === b.id}
                    className={IKONA}
                    onClick={() => setMenu({ id: b.id, replace: false })}
                  >
                    <Plus aria-hidden="true" className="size-3.5" />
                  </button>
                  <button type="button" aria-label={`Usuń blok ${i + 1}`} title="Usuń blok" className={IKONA} onClick={() => usunZCofnij(i)}>
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                </span>

                {menu?.id === b.id && (
                  <DropdownMenu open modal={false} onOpenChange={(open) => !open && setMenu(null)}>
                    {/* Sama kotwica: menu otwiera „+” albo „/” */}
                    <DropdownMenuTrigger asChild>
                      <span aria-hidden="true" tabIndex={-1} className="pointer-events-none absolute inset-x-0 bottom-0 h-0" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      sideOffset={2}
                      aria-label="Rodzaj bloku"
                      aria-labelledby={undefined}
                      onEscapeKeyDown={() => {
                        fokus.current = b.id;
                      }}
                      onCloseAutoFocus={(e) => e.preventDefault()}
                      className="w-[200px] rounded-[8px] border-black/[.07]"
                    >
                      {RODZAJE.map((r) => (
                        <DropdownMenuItem key={r.t} onSelect={() => dodaj(r.t, i, menu.replace)} className="min-h-8 cursor-pointer rounded-[6px] text-[14px]">
                          {r.nazwa}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            );
          })}
        </div>
      )}
      {body.length === 0 && (
        <button
          type="button"
          data-pusta=""
          onClick={() => dodaj("text", -1)}
          className="min-h-[34px] cursor-text rounded-[6px] text-left text-sm text-[#6b6b73] outline-none focus-visible:ring-2 focus-visible:ring-[#3f7350]"
        >
          Napisz coś o tym wierszu…
        </button>
      )}
      <div className="flex flex-wrap gap-1.5">
        {RODZAJE.map((r) => (
          <button key={r.t} type="button" className={CHIP} onClick={() => dodaj(r.t, body.length - 1)}>
            + {r.nazwa}
          </button>
        ))}
      </div>
    </section>
  );
}
