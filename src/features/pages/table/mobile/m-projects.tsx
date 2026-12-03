"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, Ellipsis, Plus, Search } from "lucide-react";

import { Button, Segment, type IsoDate } from "@/components/controls";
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

// Plakietki z makiety: Status (.st run / idle / warn / ok) i Obszar (.pill); klucze to klucze opcji szablonu
const TON_STATUSU: Record<string, string> = {
  wip: "bg-[#eff6ff] text-[#1d4ed8]",
  todo: "bg-[#f4f4f5] text-[#52525b]",
  paused: "bg-[#fef6e0] text-[#92400e]",
  done: "bg-[#ecfdf3] text-[#15803d]",
};
const TON_OBSZARU: Record<string, string> = {
  study: "bg-[#eff6ff] text-[#1d4ed8]",
  client: "bg-[#fef6e0] text-[#92400e]",
  own: "bg-[#f1f6f2] text-[#2f5239]",
};
const KOLEJNOSC = ["wip", "todo", "paused", "done"];

// Moduł Projekty na telefonie (MNProjects.dc.html): nagłówek („Wstecz”, menu, czarny „+”), tytuł z podpisem,
// szukajka, przełącznik Lista / Tablica. Lista to jedna karta: nazwa, plakietki Statusu i Obszaru, po prawej termin
// („do 20.11 · za 3 dni”, pomarańczowy gdy ≤ 3 dni i niezrobiony), bez terminu repo albo „bez terminu”.
// Tablica to tablica webu z PageTable (`board`, null bez pola Statusu: wtedy bez przełącznika); jej karta otwiera
// ten sam arkusz MRowDetail co Lista.
// Pola i opcje szablonu szukamy po nazwie, typie i etykiecie jak MBooks.
// Lista i Tablica to wiersze aktywnego widoku (`api.rows`: filtry i sort), podpis liczy wszystkie. Grupa widoku
// (pole Wyboru albo Statusu inne niż Status szablonu) dzieli listę na sekcje z szarymi plakietkami.
export function MProjects({
  title,
  api,
  today,
  onHide,
  pageMenu,
  board,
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
  board: PhoneTableApi["board"];
}) {
  const [menu, setMenu] = React.useState(false);
  const [arkuszFiltra, setArkuszFiltra] = React.useState(false);
  const [nowaKolumna, setNowaKolumna] = React.useState(false);
  const [importCsv, setImportCsv] = React.useState(false);
  const [uklad, setUklad] = React.useState<"list" | "board">("list");
  const [szukaj, setSzukaj] = React.useState("");
  const [wybrany, setWybrany] = React.useState<string | null>(null);
  // „+” wyłączony, dopóki addRow trwa: podwójne stuknięcie nie doda dwóch wierszy
  const [dodaje, setDodaje] = React.useState(false);

  const { fields } = api;
  const R = api.allRows.filter((r) => r.deletedAt === null);
  const tpl = TEMPLATES.projects;
  const pole = (k: string) => {
    const t = tpl.fields.find((f) => f.key === k);
    return t ? fields.find((p) => p.name === t.name && p.type === t.type) : undefined;
  };
  const nazwaPole = fields.find((f) => f.isTitle);
  const statusPole = pole("status");
  const obszarPole = pole("area");
  const terminPole = pole("due");
  const repoPole = pole("repo");
  // Id opcji prawdziwego pola → klucz opcji szablonu (po etykiecie) i etykieta do plakietki
  const opcja = (k: string, p: typeof statusPole, id: unknown) => {
    const o = p?.config.options?.find((x) => x.id === id);
    if (!o) return null;
    const klucz = tpl.fields.find((f) => f.key === k)?.config?.options?.find((x) => x.label === o.label)?.key ?? "";
    return { klucz, etykieta: o.label };
  };

  const pozycje = R.map((wiersz) => {
    const n = nazwaPole ? normalizeValue(nazwaPole, wiersz.values[nazwaPole.id]) : null;
    const t = terminPole ? normalizeValue(terminPole, wiersz.values[terminPole.id]) : null;
    const r = repoPole ? normalizeValue(repoPole, wiersz.values[repoPole.id]) : null;
    return {
      wiersz,
      nazwa: typeof n === "string" && n.trim() !== "" ? n : (nazwaPole?.config.empty_label ?? "Bez nazwy"),
      status: statusPole ? opcja("status", statusPole, normalizeValue(statusPole, wiersz.values[statusPole.id])) : null,
      obszar: obszarPole ? opcja("area", obszarPole, normalizeValue(obszarPole, wiersz.values[obszarPole.id])) : null,
      termin: typeof t === "string" && t !== "" ? t : null,
      repo: typeof r === "string" ? r.trim().replace(/^(https?:\/\/)?(www\.)?(github\.com\/)?/, "") : "",
    };
  });

  const wToku = pozycje.filter((p) => p.status?.klucz === "wip").length;
  const forma = rowsForm(R.length);

  const fraza = szukaj.trim().toLowerCase();
  // Status w kolejności makiety (bez statusu na końcu), w grupie termin rosnąco, bez terminu na końcu.
  // Sort widoku zastępuje termin (sort tablicy jest stabilny, więc w Statusie zostaje kolejność api.rows).
  const miejsce = (k: string | undefined) => (k && KOLEJNOSC.includes(k) ? KOLEJNOSC.indexOf(k) : KOLEJNOSC.length);
  const poId = new Map(pozycje.map((p) => [p.wiersz.id, p]));
  const widoczne = api.rows
    .flatMap((r) => poId.get(r.id) ?? [])
    .filter((p) => fraza === "" || p.nazwa.toLowerCase().includes(fraza))
    .sort(
      (a, b) =>
        miejsce(a.status?.klucz) - miejsce(b.status?.klucz) ||
        (api.view.sort.length > 0 || a.termin === b.termin
          ? 0
          : a.termin === null
            ? 1
            : b.termin === null
              ? -1
              : a.termin < b.termin
                ? -1
                : 1),
    );
  // Grupa aktywnego widoku: tylko pole Wyboru albo Statusu (Status szablonu to zwykła lista po Statusie)
  const poleGrupy = fields.find(
    (f) => f.id === api.view.groupBy && (f.type === "select" || f.type === "status") && f.id !== statusPole?.id,
  );
  const grupy = poleGrupy
    ? groupRows(fields, widoczne.map((p) => p.wiersz), poleGrupy.id)
        .map((g) => ({ klucz: g.key, nazwa: g.label, lista: g.rows.flatMap((r) => poId.get(r.id) ?? []) }))
        .filter((g) => g.lista.length > 0)
    : null;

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

  // Wiersz listy (.mn-r): nazwa, plakietki Statusu i Obszaru, po prawej termin albo repo
  const wierszListy = (p: (typeof widoczne)[number]) => {
    let prawa = p.repo || "bez terminu";
    let pilny = false;
    if (p.termin) {
      // Własny zapis zamiast relativeDue: inne słowa („za 3 dni”, „5 dni temu”) i część względna tylko do 14 dni
      const [r, m, d] = p.termin.split("-");
      const dni = Math.round((Date.parse(p.termin) - Date.parse(today)) / 864e5);
      const wzgledny =
        dni < 0 ? `${-dni} ${dni === -1 ? "dzień" : "dni"} temu` : dni === 0 ? "dziś" : dni === 1 ? "jutro" : `za ${dni} dni`;
      prawa = `do ${Number(d)}.${m}${r === today.slice(0, 4) ? "" : `.${r}`}${dni <= 14 ? ` · ${wzgledny}` : ""}`;
      pilny = dni <= 3 && p.status?.klucz !== "done";
    }
    return (
      <button
        key={p.wiersz.id}
        type="button"
        onClick={() => setWybrany(p.wiersz.id)}
        className="flex min-h-14 w-full cursor-pointer items-start gap-3 border-0 border-b border-black/6 bg-white px-3.5 py-3 text-left font-[inherit] text-inherit last:border-b-0 hover:bg-[#fafafa]"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <b className="truncate text-[15px] font-medium">{p.nazwa}</b>
          {(p.status || p.obszar) && (
            <span className="flex items-center gap-1.5">
              {p.status && (
                <span
                  className={cn(
                    "inline-flex h-[22px] items-center gap-[5px] rounded-md px-[7px] text-xs font-medium whitespace-nowrap before:size-1.5 before:flex-none before:rounded-full before:bg-current before:content-['']",
                    TON_STATUSU[p.status.klucz] ?? TON_STATUSU.todo,
                  )}
                >
                  {p.status.etykieta}
                </span>
              )}
              {p.obszar && (
                <span
                  className={cn(
                    "inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium whitespace-nowrap",
                    TON_OBSZARU[p.obszar.klucz] ?? "bg-[#f4f4f5] text-[#52525b]",
                  )}
                >
                  {p.obszar.etykieta}
                </span>
              )}
            </span>
          )}
        </span>
        <span className={cn("pt-0.5 text-xs whitespace-nowrap", pilny ? "font-semibold text-[#92400e]" : "text-[#6b6b73]")}>
          {prawa}
        </span>
      </button>
    );
  };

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
          aria-label="Dodaj projekt"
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
          {`${R.length} ${forma === "one" ? "projekt" : forma === "few" ? "projekty" : "projektów"} · ${wToku} w toku`}
        </p>
      </div>

      <div className="flex flex-col gap-4 px-4 pb-6">
        <label className="flex h-[42px] min-w-0 items-center gap-2 rounded-xl bg-[#f4f4f5] px-3 text-base text-[#71717a]">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={szukaj}
            onChange={(e) => setSzukaj(e.target.value)}
            placeholder="Szukaj w projektach"
            aria-label="Szukaj w projektach"
            className="min-w-0 flex-1 border-0 bg-transparent font-[inherit] text-[#18181b] outline-none"
          />
        </label>

        {board !== null && (
          <Segment
            value={uklad}
            onChange={setUklad}
            ariaLabel="Układ"
            options={[
              { value: "list", label: "Lista" },
              { value: "board", label: "Tablica" },
            ]}
          />
        )}

        {uklad === "board" && board !== null ? (
          <div className="-mx-4 overflow-x-auto px-4">{board((r) => setWybrany(r.id))}</div>
        ) : api.rows.length === 0 && api.view.filters.length > 0 ? (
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
        ) : widoczne.length === 0 ? (
          <p className="m-0 text-center text-xs text-muted-foreground">
            {R.length === 0 ? "Brak projektów. Dodaj pierwszy przyciskiem +." : "Brak projektów dla tej frazy."}
          </p>
        ) : grupy ? (
          grupy.map((g) => (
            <section key={g.klucz} aria-label={g.nazwa} className="flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-[22px] items-center rounded-md bg-[#f4f4f5] px-[7px] text-xs font-medium whitespace-nowrap text-[#52525b]">
                  {g.nazwa}
                </span>
                <span className="text-xs text-[#6b6b73]">{g.lista.length}</span>
              </div>
              <div className="overflow-hidden rounded-2xl border border-black/8 bg-white">{g.lista.map(wierszListy)}</div>
            </section>
          ))
        ) : (
          // .mn-grp / .mn-r
          <div className="overflow-hidden rounded-2xl border border-black/8 bg-white">{widoczne.map(wierszListy)}</div>
        )}
      </div>

      <MRowDetail
        open={wiersz !== null}
        noun={RZECZOWNIK.projects ?? title}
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
      <MFilterSheet open={arkuszFiltra} api={api} noun={["projekt", "projekty", "projektów"]} today={today} onClose={() => setArkuszFiltra(false)} />
      <MAddField open={nowaKolumna} api={api} onClose={() => setNowaKolumna(false)} />
      <MImportCsv open={importCsv} api={api} title={title} noun={["projekt", "projekty", "projektów"]} onClose={() => setImportCsv(false)} />
    </div>
  );
}
