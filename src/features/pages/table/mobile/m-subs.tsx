"use client";

import * as React from "react";
import { Ellipsis, Plus } from "lucide-react";

import { Button, Segment, type IsoDate } from "@/components/controls";
import { subscriptionTiles, subsStats } from "@/features/subscriptions/tiles-model";
import { MSubAdd } from "@/features/subscriptions/m-sub-add";
import { cn } from "@/lib/utils";
import { formatMoney, monthlyAmount } from "../../fields";
import { rowsForm } from "../../rows-label";
import type { PhoneTableApi } from "../page-table";
import { MRowDetail } from "./m-row-detail";
import { MAddField } from "./m-add-field";
import { MImportCsv } from "./m-import-csv";
import { MFilterSheet } from "./m-filter-sheet";
import { MTableMenu } from "./m-table-menu";

// Kolory kategorii z makiety, po kolejności opcji pola Kategoria (Rozrywka, Chmura, Zdrowie, Praca, Sport, …)
const KOLORY = ["#7f1d1d", "#1d4ed8", "#3f7350", "#c2410c", "#ea580c", "#6366f1", "#71717a"];
const MIESIACE = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

// Moduł Subskrypcje na telefonie (MNSubs.dc.html): duży tytuł z czarnym „+” (bez „Wstecz”, jak w makiecie),
// podpis z liczbą aktywnych, karta sumy (Miesiąc / Rok, pasek i legenda kategorii), poziomo przewijana kolejka
// najbliższych odnowień, chipy kategorii i lista. Kafelki i sumy liczy model webu (`subscriptionTiles`, `subsStats`).
// Stuknięcie wiersza albo karty kolejki otwiera MRowDetail, „+” arkusz MSubAdd.
// Lista to wiersze aktywnego widoku (`api.rows`: filtry i sort), suma, kolejka, podpis i chipy liczą wszystkie.
export function MSubs({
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
  const [okres, setOkres] = React.useState<"month" | "year">("month");
  const [kat, setKat] = React.useState<string | null>(null);
  const [wybrany, setWybrany] = React.useState<string | null>(null);
  const [dodawanie, setDodawanie] = React.useState(false);

  const { fields } = api;
  const kafle = subscriptionTiles(fields, api.allRows, today);
  const staty = subsStats(kafle);
  const opcje = fields.find((f) => f.type === "select")?.config.options ?? [];
  const kolor = (kategoria: string | null) => {
    const i = opcje.findIndex((o) => o.label === kategoria);
    return i < 0 ? "#18181b" : KOLORY[i % KOLORY.length];
  };
  const forma = rowsForm(staty.active);
  const rok = okres === "year";

  // Pasek i legenda: suma aktywnych w kategorii (w wybranym okresie); bez kategorii osobno
  const kategorie = [...opcje.map((o) => o.label as string | null), null]
    .map((k) => ({
      nazwa: k,
      suma: kafle
        .filter((t) => t.active && t.category === k && t.amount)
        .reduce((a, t) => a + monthlyAmount(t.amount!) * (rok ? 12 : 1), 0),
    }))
    .filter((k) => k.suma > 0);

  const kolejka = kafle
    .filter((t) => t.active && t.next !== null && (t.days ?? -1) >= 0)
    .sort((a, b) => (a.next! < b.next! ? -1 : a.next! > b.next! ? 1 : 0))
    .slice(0, 6);

  const chipy = opcje
    .map((o) => ({ nazwa: o.label, n: kafle.filter((t) => t.category === o.label).length }))
    .filter((c) => c.n > 0)
    // Najliczniejsze pierwsze (makieta); sort jest stabilny, więc remis zostawia kolejność opcji
    .sort((a, b) => b.n - a.n);
  // Kategoria, która straciła ostatni wiersz, nie ma już chipa: wracamy do „Wszystkie”
  const aktywnyKat = chipy.some((c) => c.nazwa === kat) ? kat : null;
  // Wstrzymane zawsze na końcu listy; aktywne po następnym odnowieniu (bez daty na końcu), a przy sorcie widoku
  // (szablon ma sort po odnowieniu) w kolejności api.rows
  const poId = new Map(kafle.map((t) => [t.row.id, t]));
  const lista = api.rows
    .flatMap((r) => poId.get(r.id) ?? [])
    .filter((t) => aktywnyKat === null || t.category === aktywnyKat)
    .sort((a, b) =>
      a.active !== b.active
        ? a.active
          ? -1
          : 1
        : api.view.sort.length > 0 || a.next === b.next
            ? 0
            : a.next === null
              ? 1
              : b.next === null
                ? -1
                : a.next < b.next
                  ? -1
                  : 1,
    );

  const wiersz = wybrany === null ? null : (api.allRows.find((r) => r.id === wybrany && r.deletedAt === null) ?? null);

  const kiedy = (days: number, next: string) =>
    days === 0 ? "dziś" : days === 1 ? "jutro" : days <= 7 ? `za ${days} dni` : `${Number(next.slice(8, 10))} ${MIESIACE[Number(next.slice(5, 7)) - 1]}`;

  // Chip 36 px jak w makiecie; pseudo-element poszerza pole dotyku do 44 px
  const chip = (wartosc: string | null, etykieta: string, n: number) => (
    <button
      key={etykieta}
      type="button"
      aria-pressed={aktywnyKat === wartosc}
      onClick={() => setKat(wartosc)}
      className={cn(
        "relative inline-flex h-9 flex-none after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 font-[inherit] text-sm font-medium whitespace-nowrap",
        aktywnyKat === wartosc ? "border-[#18181b] bg-[#18181b] text-white" : "border-black/12 bg-white text-[#27272a]",
      )}
    >
      {etykieta} <span className={aktywnyKat === wartosc ? "text-[#d4d4d8]" : "text-[#a1a1aa]"}>{n}</span>
    </button>
  );

  return (
    <div className="-mx-4 -mt-2 flex flex-col bg-[#fafafa]">
      {/* .mn-lt: duży tytuł z podpisem i czarny „+” po prawej */}
      <div className="flex items-end justify-between gap-2.5 px-4 pt-3 pb-3">
        <div className="min-w-0">
          <h1 className="m-0 text-[30px] leading-9 font-bold tracking-[-.025em]">{title}</h1>
          <p className="mt-0.5 mb-0 text-sm text-[#6b6b73]">
            {`${staty.active} ${forma === "one" ? "aktywna" : forma === "few" ? "aktywne" : "aktywnych"}`}
          </p>
        </div>
        <div className="flex gap-1 pb-0.5">
          <Button variant="ghost" icon aria-label="Więcej" aria-haspopup="dialog" onClick={() => setMenu(true)}>
            <Ellipsis size={20} aria-hidden="true" />
          </Button>
          <button
            type="button"
            aria-label="Dodaj subskrypcję"
            disabled={api.readOnly}
            onClick={() => setDodawanie(true)}
            className="grid size-11 flex-none cursor-pointer place-items-center rounded-xl border-0 bg-[#18181b] text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus size={22} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-4 px-4 pb-6">
        {/* Karta sumy */}
        <section aria-label="Suma subskrypcji" className="flex flex-col gap-3 rounded-2xl border border-black/8 bg-white px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] text-[#6b6b73]">{rok ? "Rocznie" : "Miesięcznie"}</span>
            <div className="w-[150px]">
              <Segment
                ariaLabel="Okres"
                fill
                value={okres}
                onChange={setOkres}
                options={[
                  { value: "month", label: "Miesiąc" },
                  { value: "year", label: "Rok" },
                ]}
              />
            </div>
          </div>
          <b className="text-[34px] leading-[1.1] font-bold tracking-[-.025em] tabular-nums">
            {`${formatMoney(rok ? staty.yearly : staty.monthly)} zł`}
          </b>
          {kategorie.length > 0 && (
            <>
              <div data-testid="pasek" aria-hidden="true" className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
                {kategorie.map((k) => (
                  <i key={k.nazwa ?? "-"} style={{ flex: k.suma, background: kolor(k.nazwa) }} />
                ))}
              </div>
              <div data-testid="legenda" className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-[#6b6b73]">
                {kategorie
                  .slice()
                  .sort((a, b) => b.suma - a.suma)
                  .map((k) => (
                    <span key={k.nazwa ?? "-"} className="flex items-center gap-[5px]">
                      <span className="inline-block size-2 flex-none rounded-full" style={{ background: kolor(k.nazwa) }} />
                      {`${k.nazwa ?? "Bez kategorii"} ${Math.round(k.suma).toLocaleString("pl-PL")} zł`}
                    </span>
                  ))}
              </div>
            </>
          )}
        </section>

        {kolejka.length > 0 && (
          <section aria-labelledby="subs-kolejka" className="flex flex-col gap-2.5">
            <h2 id="subs-kolejka" className="m-0 text-[17px] font-semibold tracking-[-.01em]">
              Najbliższe odnowienia
            </h2>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
              {kolejka.map((t) => (
                <button
                  key={t.row.id}
                  type="button"
                  onClick={() => setWybrany(t.row.id)}
                  className="flex w-[150px] flex-none cursor-pointer flex-col items-start gap-2 rounded-2xl border border-black/8 bg-white p-3 text-left font-[inherit] text-inherit"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-[30px] place-items-center rounded-[9px] text-xs font-bold text-white"
                    style={{ background: kolor(t.category) }}
                  >
                    {t.ini.charAt(0)}
                  </span>
                  <b className="w-full truncate font-semibold">{t.name}</b>
                  <span className="text-xs text-[#6b6b73] tabular-nums">
                    {`${kiedy(t.days!, t.next!)} · ${t.amount ? `${formatMoney(t.amount.amount)} zł` : "—"}`}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {chipy.length > 0 && (
          <div className="-mx-4 -my-1 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
            {chip(null, "Wszystkie", kafle.length)}
            {chipy.map((c) => chip(c.nazwa, c.nazwa, c.n))}
          </div>
        )}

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
        ) : lista.length === 0 ? (
          <p className="m-0 text-center text-xs text-muted-foreground">
            {kafle.length === 0 ? "Brak subskrypcji. Dodaj pierwszą przyciskiem +." : "Brak subskrypcji w tej kategorii."}
          </p>
        ) : (
          // .mn-grp / .mn-r
          <div role="group" aria-label="Lista subskrypcji" className="overflow-hidden rounded-2xl border border-black/8 bg-white">
            {lista.map((t) => {
              const data = t.next
                ? `${t.next.slice(8, 10)}.${t.next.slice(5, 7)}${t.next.slice(0, 4) === today.slice(0, 4) ? "" : `.${t.next.slice(0, 4)}`}`
                : null;
              const stan = !t.active ? "wstrzymana" : data ? `odnowienie ${data}` : "brak daty";
              return (
                <button
                  key={t.row.id}
                  type="button"
                  onClick={() => setWybrany(t.row.id)}
                  className={cn(
                    "flex min-h-14 w-full cursor-pointer items-center gap-3 border-0 border-b border-black/6 bg-white px-3.5 py-2.5 text-left font-[inherit] text-inherit last:border-b-0 hover:bg-[#fafafa]",
                    !t.active && "opacity-55",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="grid size-[30px] flex-none place-items-center rounded-[9px] text-xs font-bold text-white"
                    style={{ background: kolor(t.category) }}
                  >
                    {t.ini.charAt(0)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-px">
                    <b className="truncate text-[15px] font-medium">{t.name}</b>
                    <span className="truncate text-[13px] text-[#6b6b73]">{t.category ? `${t.category} · ${stan}` : stan}</span>
                  </span>
                  <span className="flex flex-none flex-col items-end">
                    <span className="font-semibold text-[#18181b] tabular-nums">{t.amount ? `${formatMoney(t.amount.amount)} zł` : "—"}</span>
                    {t.amount && <span className="text-xs text-[#6b6b73]">{t.amount.cycle === "year" ? "/ rok" : "/ mies."}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <MRowDetail
        open={wiersz !== null}
        noun="Subskrypcja"
        row={wiersz}
        fields={fields}
        readOnly={api.readOnly}
        today={today}
        onClose={() => setWybrany(null)}
        api={api}
      />
      {dodawanie && (
        <MSubAdd
          fields={fields}
          today={today}
          onClose={() => setDodawanie(false)}
          onSave={async (values) => (await api.addRow(values)) !== null}
        />
      )}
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
      <MFilterSheet open={arkuszFiltra} api={api} noun={["subskrypcję", "subskrypcje", "subskrypcji"]} today={today} onClose={() => setArkuszFiltra(false)} />
      <MAddField open={nowaKolumna} api={api} onClose={() => setNowaKolumna(false)} />
      <MImportCsv open={importCsv} api={api} title={title} noun={["subskrypcję", "subskrypcje", "subskrypcji"]} onClose={() => setImportCsv(false)} />
    </div>
  );
}
