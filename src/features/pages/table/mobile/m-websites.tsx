"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, Ellipsis, Globe, Plus, Search } from "lucide-react";

import { Button, type IsoDate } from "@/components/controls";
import { cn } from "@/lib/utils";
import { normalizeValue } from "../../fields";
import { rowsForm } from "../../rows-label";
import { TEMPLATES } from "../../templates";
import type { PhoneTableApi } from "../page-table";
import { MRowDetail, RZECZOWNIK } from "./m-row-detail";
import { MAddField } from "./m-add-field";
import { MImportCsv } from "./m-import-csv";
import { MFilterSheet } from "./m-filter-sheet";
import { MTableMenu } from "./m-table-menu";

// Plakietki Statusu z makiety (.st ok / run / warn / idle); klucze to klucze opcji szablonu
const TON_STATUSU: Record<string, string> = {
  live: "bg-[#ecfdf3] text-[#15803d]",
  building: "bg-[#eff6ff] text-[#1d4ed8]",
  quote: "bg-[#fef6e0] text-[#92400e]",
  paused: "bg-[#f4f4f5] text-[#52525b]",
};

// Moduł Strony WWW na telefonie (MNWebsites.dc.html): nagłówek („Wstecz”, menu, czarny „+”), tytuł z podpisem,
// szukajka i jedna karta: glob w szarym kwadracie, nazwa, „adres · klient · hosting”, po prawej plakietka Statusu.
// Lista to wiersze aktywnego widoku (`api.rows`: jego filtry i sort, bez sortu pozycja), podpis liczy wszystkie.
// Pola i opcje szablonu szukamy po nazwie, typie i etykiecie jak MBooks.
export function MWebsites({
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
  const [szukaj, setSzukaj] = React.useState("");
  const [wybrany, setWybrany] = React.useState<string | null>(null);
  // „+” wyłączony, dopóki addRow trwa: podwójne stuknięcie nie doda dwóch wierszy
  const [dodaje, setDodaje] = React.useState(false);

  const { fields } = api;
  const R = api.allRows.filter((r) => r.deletedAt === null);
  const tpl = TEMPLATES.websites;
  const pole = (k: string) => {
    const t = tpl.fields.find((f) => f.key === k);
    return t ? fields.find((p) => p.name === t.name && p.type === t.type) : undefined;
  };
  const nazwaPole = fields.find((f) => f.isTitle);
  const urlPole = pole("url");
  const klientPole = pole("client");
  const statusPole = pole("status");
  const hostPole = pole("host");

  const pozycje = R.map((wiersz) => {
    const n = nazwaPole ? normalizeValue(nazwaPole, wiersz.values[nazwaPole.id]) : null;
    const u = urlPole ? normalizeValue(urlPole, wiersz.values[urlPole.id]) : null;
    const k = klientPole ? normalizeValue(klientPole, wiersz.values[klientPole.id]) : null;
    const s = statusPole ? normalizeValue(statusPole, wiersz.values[statusPole.id]) : null;
    const h = hostPole ? normalizeValue(hostPole, wiersz.values[hostPole.id]) : null;
    const opcjaStatusu = statusPole?.config.options?.find((o) => o.id === s);
    return {
      wiersz,
      nazwa: typeof n === "string" && n.trim() !== "" ? n : (nazwaPole?.config.empty_label ?? "Bez nazwy"),
      adres: typeof u === "string" ? u.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "") : "",
      klient: typeof k === "string" ? k.trim() : "",
      hosting: hostPole?.config.options?.find((o) => o.id === h)?.label ?? "",
      status: opcjaStatusu
        ? {
            klucz: tpl.fields.find((f) => f.key === "status")?.config?.options?.find((o) => o.label === opcjaStatusu.label)?.key ?? "",
            etykieta: opcjaStatusu.label,
          }
        : null,
    };
  });

  const naZywo = pozycje.filter((p) => p.status?.klucz === "live").length;
  const forma = rowsForm(R.length);

  const fraza = szukaj.trim().toLowerCase();
  const poId = new Map(pozycje.map((p) => [p.wiersz.id, p]));
  const widoczne = api.rows.flatMap((r) => poId.get(r.id) ?? []).filter(
    (p) => fraza === "" || p.nazwa.toLowerCase().includes(fraza) || p.adres.toLowerCase().includes(fraza),
  );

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
          aria-label="Dodaj stronę"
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
          {`${R.length} ${forma === "one" ? "strona" : forma === "few" ? "strony" : "stron"} · ${naZywo} na żywo`}
        </p>
      </div>

      <div className="flex flex-col gap-4 px-4 pb-6">
        <label className="flex h-[42px] min-w-0 items-center gap-2 rounded-xl bg-[#f4f4f5] px-3 text-base text-[#71717a]">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={szukaj}
            onChange={(e) => setSzukaj(e.target.value)}
            placeholder="Szukaj stron"
            aria-label="Szukaj stron"
            className="min-w-0 flex-1 border-0 bg-transparent font-[inherit] text-[#18181b] outline-none"
          />
        </label>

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
        ) : widoczne.length === 0 ? (
          <p className="m-0 text-center text-xs text-muted-foreground">
            {R.length === 0 ? "Brak stron. Dodaj pierwszą przyciskiem +." : "Brak stron dla tej frazy."}
          </p>
        ) : (
          // .mn-grp / .mn-r
          <div className="overflow-hidden rounded-2xl border border-black/8 bg-white">
            {widoczne.map((p) => {
              const opis = [p.adres, p.klient, p.hosting].filter(Boolean).join(" · ");
              return (
                <button
                  key={p.wiersz.id}
                  type="button"
                  onClick={() => setWybrany(p.wiersz.id)}
                  className="flex min-h-14 w-full cursor-pointer items-center gap-3 border-0 border-b border-black/6 bg-white px-3.5 py-2.5 text-left font-[inherit] text-inherit last:border-b-0 hover:bg-[#fafafa]"
                >
                  {/* .mn-av: glob w szarym kwadracie */}
                  <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-[10px] bg-[#f4f4f5] text-[#3f3f46]">
                    <Globe size={18} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-px">
                    <b className="truncate text-[15px] font-medium">{p.nazwa}</b>
                    {opis && <span className="truncate text-[13px] text-[#6b6b73]">{opis}</span>}
                  </span>
                  {p.status && (
                    <span
                      className={cn(
                        "inline-flex h-[22px] items-center gap-[5px] rounded-md px-[7px] text-xs font-medium whitespace-nowrap before:size-1.5 before:flex-none before:rounded-full before:bg-current before:content-['']",
                        TON_STATUSU[p.status.klucz] ?? TON_STATUSU.paused,
                      )}
                    >
                      {p.status.etykieta}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <MRowDetail
        open={wiersz !== null}
        noun={RZECZOWNIK.websites ?? title}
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
      <MFilterSheet open={arkuszFiltra} api={api} noun={["stronę", "strony", "stron"]} today={today} onClose={() => setArkuszFiltra(false)} />
      <MAddField open={nowaKolumna} api={api} onClose={() => setNowaKolumna(false)} />
      <MImportCsv open={importCsv} api={api} title={title} noun={["stronę", "strony", "stron"]} onClose={() => setImportCsv(false)} />
    </div>
  );
}
