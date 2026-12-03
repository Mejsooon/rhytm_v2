"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, Ellipsis, Plus, Search } from "lucide-react";

import { Button, type IsoDate } from "@/components/controls";
import { cn } from "@/lib/utils";
import { normalizeValue } from "../../fields";
import { rowsForm } from "../../rows-label";
import { groupRows } from "../../table-views";
import { TEMPLATES } from "../../templates";
import type { PhoneTableApi } from "../page-table";
import { MRowDetail, RZECZOWNIK } from "./m-row-detail";
import { MAddField } from "./m-add-field";
import { MImportCsv } from "./m-import-csv";
import { MFilterSheet } from "./m-filter-sheet";
import { MTableMenu } from "./m-table-menu";

type Filtr = "all" | "reading" | "want" | "year";

// Plakietka statusu (.st run / ok / idle z makiety)
const TON = {
  reading: "bg-[#eff6ff] text-[#1d4ed8]",
  read: "bg-[#ecfdf3] text-[#15803d]",
  want: "bg-[#f4f4f5] text-[#52525b]",
  none: "bg-[#f4f4f5] text-[#52525b]",
};
// Kolory okładek z makiety; okładka dostaje kolor z prostego hasha tytułu
const OKLADKI = ["#1d4ed8", "#7f1d1d", "#3f7350", "#a16207", "#18181b", "#c2410c", "#6366f1", "#0e7490"];

// Moduł Książki na telefonie (MNBooks.dc.html): nagłówek („Wstecz”, menu, czarny „+”), tytuł z podpisem, szukajka,
// chipy, dwie karty (przeczytane w roku, średnia ocena) i grupy według Statusu. Pola i opcje szablonu szukamy
// po nazwie, typie i etykiecie jak `moduleKpis`, więc przemianowane albo brakujące pole (Postęp) niczego nie psuje.
// Stuknięcie wiersza i „+” otwierają arkusz MRowDetail; wiersz bierzemy z `api.allRows` przy każdym renderze.
// Lista to wiersze aktywnego widoku (`api.rows`: filtry i sort), podpis, chipy i karty liczą wszystkie. Grupa widoku
// (pole Wyboru albo Statusu inne niż Status szablonu) zastępuje grupy Statusu; plakietki grup są wtedy szare.
export function MBooks({
  title,
  api,
  today,
  onHide,
  pageMenu,
}: {
  title: string;
  api: Pick<
    PhoneTableApi,
    "fields" | "rows" | "allRows" | "view" | "patchView" | "setGroupBy" | "addField" | "importCsv" | "readOnly" | "addRow" | "updateCell" | "deleteRow" | "duplicateRow" | "editRow"
  >;
  today: IsoDate;
  // Menu tabeli (MTableMenu): ukrycie modułu i menu strony (nazwa, ikona, usunięcie); bez nich wierszy nie ma
  onHide?: () => void;
  pageMenu?: (open: boolean, onClose: () => void) => React.ReactNode;
}) {
  const [menu, setMenu] = React.useState(false);
  const [arkuszFiltra, setArkuszFiltra] = React.useState(false);
  const [nowaKolumna, setNowaKolumna] = React.useState(false);
  const [importCsv, setImportCsv] = React.useState(false);
  const [filtr, setFiltr] = React.useState<Filtr>("all");
  const [szukaj, setSzukaj] = React.useState("");
  const [wybrany, setWybrany] = React.useState<string | null>(null);
  // „+” wyłączony, dopóki addRow trwa: podwójne stuknięcie nie doda dwóch wierszy
  const [dodaje, setDodaje] = React.useState(false);

  const { fields } = api;
  const R = api.allRows.filter((r) => r.deletedAt === null);
  const tpl = TEMPLATES.books;
  const pole = (k: string) => {
    const t = tpl.fields.find((f) => f.key === k);
    return t ? fields.find((p) => p.name === t.name && p.type === t.type) : undefined;
  };
  const tytulPole = fields.find((f) => f.isTitle);
  const autorPole = pole("author");
  const statusPole = pole("status");
  const postepPole = pole("progress");
  const ocenaPole = pole("rating");
  const dataPole = pole("date");
  // Klucz opcji szablonu (reading / read / want) → id opcji w prawdziwym polu
  const idOpcji = (klucz: string) => {
    const etykieta = tpl.fields.find((f) => f.key === "status")?.config?.options?.find((o) => o.key === klucz)?.label;
    return statusPole?.config.options?.find((o) => o.label === etykieta)?.id;
  };
  const rok = today.slice(0, 4);

  const pozycje = R.map((wiersz) => {
    const t = tytulPole ? normalizeValue(tytulPole, wiersz.values[tytulPole.id]) : null;
    const tytul = typeof t === "string" && t.trim() !== "" ? t : (tytulPole?.config.empty_label ?? "Bez tytułu");
    const a = autorPole ? normalizeValue(autorPole, wiersz.values[autorPole.id]) : null;
    const s = statusPole ? normalizeValue(statusPole, wiersz.values[statusPole.id]) : null;
    const status = (["reading", "read", "want"] as const).find((k) => idOpcji(k) !== undefined && idOpcji(k) === s) ?? "none";
    const p = postepPole ? normalizeValue(postepPole, wiersz.values[postepPole.id]) : null;
    const o = ocenaPole ? normalizeValue(ocenaPole, wiersz.values[ocenaPole.id]) : null;
    const d = dataPole ? normalizeValue(dataPole, wiersz.values[dataPole.id]) : null;
    return {
      wiersz,
      tytul,
      autor: typeof a === "string" ? a.trim() : "",
      status,
      postep: typeof p === "number" ? Math.max(0, Math.min(100, p)) : null,
      ocena: typeof o === "number" && o > 0 ? Math.round(o) : null,
      data: typeof d === "string" ? d : null,
    };
  });

  const wRoku = pozycje.filter((p) => p.status === "read" && p.data?.startsWith(rok));
  const ostatnia = wRoku.slice().sort((a, b) => (a.data! < b.data! ? 1 : a.data! > b.data! ? -1 : 0))[0];
  const oceny = pozycje.flatMap((p) => (p.ocena === null ? [] : [p.ocena]));
  const srednia = oceny.length ? (oceny.reduce((a, v) => a + v, 0) / oceny.length).toFixed(1).replace(".", ",") : "—";
  const formaKsiazek = rowsForm(R.length);
  const formaPrzeczytanych = rowsForm(wRoku.length);
  const formaOcen = rowsForm(oceny.length);
  const ile = (k: string) => pozycje.filter((p) => p.status === k).length;

  const fraza = szukaj.trim().toLowerCase();
  const poId = new Map(pozycje.map((p) => [p.wiersz.id, p]));
  const widoczne = api.rows.flatMap((r) => poId.get(r.id) ?? []).filter(
    (p) =>
      (filtr === "all" || (filtr === "year" ? p.status === "read" && !!p.data?.startsWith(rok) : p.status === filtr)) &&
      (fraza === "" || p.tytul.toLowerCase().includes(fraza) || p.autor.toLowerCase().includes(fraza)),
  );
  // Grupa aktywnego widoku: tylko pole Wyboru albo Statusu (inne niż Status szablonu, który dają grupy niżej)
  const poleGrupy = fields.find(
    (f) => f.id === api.view.groupBy && (f.type === "select" || f.type === "status") && f.id !== statusPole?.id,
  );
  // Grupy w kolejności makiety; wiersze bez statusu na końcu, żeby nie znikały
  const grupy = (
    poleGrupy
      ? groupRows(fields, widoczne.map((p) => p.wiersz), poleGrupy.id).map((g) => ({
          klucz: g.key,
          nazwa: g.label,
          ton: TON.none,
          lista: g.rows.flatMap((r) => poId.get(r.id) ?? []),
        }))
      : [
          { klucz: "reading" as const, nazwa: "Czytam" },
          { klucz: "read" as const, nazwa: "Przeczytane" },
          { klucz: "want" as const, nazwa: "Chcę przeczytać" },
          { klucz: "none" as const, nazwa: "Bez statusu" },
        ].map((g) => {
          const lista = widoczne.filter((p) => p.status === g.klucz);
          // Przeczytane: najnowsza data na górze, bez daty na końcu (sort widoku ma pierwszeństwo)
          if (g.klucz === "read" && api.view.sort.length === 0) {
            lista.sort((a, b) => (a.data === b.data ? 0 : a.data === null ? 1 : b.data === null ? -1 : a.data < b.data ? 1 : -1));
          }
          return { ...g, ton: TON[g.klucz], lista };
        })
  ).filter((g) => g.lista.length > 0);

  const wiersz = wybrany === null ? null : (R.find((r) => r.id === wybrany) ?? null);

  async function dodaj() {
    if (dodaje) return;
    setDodaje(true);
    try {
      const nowy = await api.addRow();
      if (nowy) setWybrany(nowy.id);
    } finally {
      setDodaje(false);
    }
  }

  // Chip 36 px jak w makiecie; pseudo-element poszerza pole dotyku do 44 px
  const chip = (wartosc: Filtr, etykieta: string, n?: number) => (
    <button
      type="button"
      aria-pressed={filtr === wartosc}
      onClick={() => setFiltr(wartosc)}
      className={cn(
        "relative inline-flex h-9 flex-none after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 font-[inherit] text-sm font-medium whitespace-nowrap",
        filtr === wartosc ? "border-[#18181b] bg-[#18181b] text-white" : "border-black/12 bg-white text-[#27272a]",
      )}
    >
      {etykieta}
      {n !== undefined && " "}
      {n !== undefined && <span className={filtr === wartosc ? "text-[#d4d4d8]" : "text-[#a1a1aa]"}>{n}</span>}
    </button>
  );

  return (
    <div className="-mx-4 -mt-2 flex flex-col bg-[#fafafa]">
      <header className="m-head border-b-0 px-2">
        <Button variant="ghost" icon asChild>
          <Link href="/wiecej" aria-label="Wstecz">
            <ChevronLeft size={20} aria-hidden="true" />
          </Link>
        </Button>
        <div className="flex-1" />
        <Button variant="ghost" icon aria-label="Więcej" aria-haspopup="dialog" onClick={() => setMenu(true)}>
          <Ellipsis size={20} aria-hidden="true" />
        </Button>
        <button
          type="button"
          aria-label="Dodaj książkę"
          disabled={api.readOnly || dodaje}
          onClick={() => void dodaj()}
          className="grid size-11 flex-none cursor-pointer place-items-center rounded-xl border-0 bg-[#18181b] text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={22} aria-hidden="true" />
        </button>
      </header>

      {/* .mn-lt: duży tytuł z podpisem */}
      <div className="px-4 pt-1 pb-3">
        <h1 className="m-0 text-[30px] leading-9 font-bold tracking-[-.025em]">{title}</h1>
        <p className="mt-0.5 mb-0 text-sm text-[#6b6b73]">
          {`${R.length} ${formaKsiazek === "one" ? "książka" : formaKsiazek === "few" ? "książki" : "książek"} · ${wRoku.length} ${
            formaPrzeczytanych === "one" ? "przeczytana" : formaPrzeczytanych === "few" ? "przeczytane" : "przeczytanych"
          } w ${rok}`}
        </p>
      </div>

      <div className="flex flex-col gap-4 px-4 pb-6">
        <label className="flex h-[42px] min-w-0 items-center gap-2 rounded-xl bg-[#f4f4f5] px-3 text-base text-[#71717a]">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={szukaj}
            onChange={(e) => setSzukaj(e.target.value)}
            placeholder="Szukaj w książkach"
            aria-label="Szukaj w książkach"
            className="min-w-0 flex-1 border-0 bg-transparent font-[inherit] text-[#18181b] outline-none"
          />
        </label>

        <div className="-mx-4 -my-1 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
          {chip("all", "Wszystkie")}
          {chip("reading", "Czytam", ile("reading"))}
          {chip("want", "Do przeczytania", ile("want"))}
          {chip("year", rok, wRoku.length)}
        </div>

        {/* .mn-kp: dwie karty */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex min-w-0 flex-col gap-0.5 rounded-[14px] border border-black/8 bg-white px-3.5 py-3">
            <span className="text-xs text-[#6b6b73]">{`Przeczytane w ${rok}`}</span>
            <b className="text-[22px] font-bold tracking-[-.02em] tabular-nums">{wRoku.length}</b>
            {ostatnia && <span className="truncate text-xs text-[#6b6b73]">{`ostatnia: ${ostatnia.tytul}`}</span>}
          </div>
          <div className="flex min-w-0 flex-col gap-0.5 rounded-[14px] border border-black/8 bg-white px-3.5 py-3">
            <span className="text-xs text-[#6b6b73]">Średnia ocena</span>
            <b className="text-[22px] font-bold tracking-[-.02em] tabular-nums">
              <span>{srednia}</span>
              <small className="ml-[3px] text-[13px] font-medium tracking-normal text-[#6b6b73]">/ 5</small>
            </b>
            <span className="text-xs text-[#6b6b73]">{`${oceny.length} ${formaOcen === "one" ? "ocena" : formaOcen === "few" ? "oceny" : "ocen"}`}</span>
          </div>
        </div>

        {api.rows.length === 0 && api.view.filters.length > 0 ? (
          <div className="flex flex-col items-center gap-2 py-2">
            <p className="m-0 text-sm text-muted-foreground">Brak wyników</p>
            <button
              type="button"
              onClick={() => void api.patchView({ filters: [] })}
              className="min-h-11 cursor-pointer rounded-xl border border-black/12 bg-white px-4 font-[inherit] text-sm font-medium text-[#18181b]"
            >
              Wyczyść filtr
            </button>
          </div>
        ) : (
          grupy.length === 0 && (
            <p className="m-0 text-center text-xs text-muted-foreground">
              {R.length === 0 ? "Brak książek. Dodaj pierwszą przyciskiem +." : "Brak książek w tym filtrze."}
            </p>
          )
        )}

        {grupy.map((g) => (
          <section key={g.klucz} aria-label={g.nazwa} className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2">
              <span className={cn("inline-flex h-[22px] items-center rounded-md px-[7px] text-xs font-medium whitespace-nowrap", g.ton)}>
                {g.nazwa}
              </span>
              <span className="text-xs text-[#6b6b73]">{g.lista.length}</span>
            </div>
            {/* .mn-grp / .mn-r */}
            <div className="overflow-hidden rounded-2xl border border-black/8 bg-white">
              {g.lista.map((p) => {
                const hash = [...p.tytul].reduce((h, z) => (h * 31 + z.charCodeAt(0)) % 9973, 0);
                const dzien = p.data ? `${Number(p.data.slice(8, 10))}.${p.data.slice(5, 7)}` : null;
                const podpis = p.status === "read" && dzien ? [p.autor, dzien].filter(Boolean).join(" · ") : p.autor;
                return (
                  <button
                    key={p.wiersz.id}
                    type="button"
                    onClick={() => setWybrany(p.wiersz.id)}
                    className="flex min-h-14 w-full cursor-pointer items-center gap-3 border-0 border-b border-black/6 bg-white px-3.5 py-2.5 text-left font-[inherit] text-inherit last:border-b-0 hover:bg-[#fafafa]"
                  >
                    {/* .bk-cv: okładka z pierwszą literą */}
                    <span
                      aria-hidden="true"
                      className="grid h-12 w-[34px] flex-none place-items-center rounded-[5px_7px_7px_5px] text-[15px] font-bold text-white shadow-[inset_3px_0_0_rgba(0,0,0,.18)]"
                      style={{ background: OKLADKI[hash % OKLADKI.length] }}
                    >
                      {p.tytul.charAt(0).toUpperCase()}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-px">
                      <b className="truncate text-[15px] font-medium">{p.tytul}</b>
                      {podpis && <span className="truncate text-[13px] text-[#6b6b73]">{podpis}</span>}
                      {p.status === "reading" && p.postep !== null && (
                        <span data-testid="postep" className="mt-1 block h-1.5 w-[120px] overflow-hidden rounded-full bg-[#f4f4f5]">
                          <i className="block h-full rounded-full bg-[#6b9a78]" style={{ width: `${p.postep}%` }} />
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-1 text-sm whitespace-nowrap text-[#6b6b73]">
                      {p.status === "reading" && p.postep !== null && <span className="text-xs tabular-nums">{`${p.postep}%`}</span>}
                      {p.status === "read" && p.ocena !== null && (
                        <span role="img" aria-label={`${p.ocena} na 5`} className="text-[13px] tracking-[1px] text-[#ca8a04]">
                          {"★".repeat(Math.min(5, p.ocena))}
                          <span className="text-[#e4e4e7]">{"★".repeat(Math.max(0, 5 - p.ocena))}</span>
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <MRowDetail
        open={wiersz !== null}
        noun={RZECZOWNIK.books ?? title}
        row={wiersz}
        fields={fields}
        readOnly={api.readOnly}
        today={today}
        onClose={() => setWybrany(null)}
        api={api}
      />
      <MTableMenu
        open={menu}
        title={title}
        api={api}
        onClose={() => setMenu(false)}
        onFilter={() => setArkuszFiltra(true)}
        onAddField={() => setNowaKolumna(true)}
        onImport={() => setImportCsv(true)}
        onHide={onHide}
        pageMenu={pageMenu}
      />
      <MFilterSheet open={arkuszFiltra} api={api} noun={["książkę", "książki", "książek"]} today={today} onClose={() => setArkuszFiltra(false)} />
      <MAddField open={nowaKolumna} api={api} onClose={() => setNowaKolumna(false)} />
      <MImportCsv open={importCsv} api={api} title={title} noun={["książkę", "książki", "książek"]} onClose={() => setImportCsv(false)} />
    </div>
  );
}
