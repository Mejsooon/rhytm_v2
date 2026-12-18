"use client";

// Ekran „Pieniądze / subskrypcje” (CMMoneySubs): odczyt sześciu liczb, podział na rodzaje, lista i prawa kolumna.
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ellipsis, Plus, Upload } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { restoreRow } from "@/features/pages/actions";
import { CsvImportDialog } from "@/features/pages/table/csv-import-dialog";
import { plPlural } from "@/features/sport/model";
import { BLAD_ZAPISU, BTN, FERR, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { monthBounds } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { dzienMies, formatZl, monthStats, subsLead, subsReadout, type MoneyData } from "./model";
import { MoneyReadouts, ViewSwitch } from "./readouts";
import { BEZ_FILTRA, SubsList, type SubsWidok } from "./subs-list";
import { SubsSide } from "./subs-side";
import { SubscriptionDialog } from "./subscription-dialog";
import { deleteSubscription, setSubscriptionActive, setSubscriptionRemind, undoSubscription } from "./subscription-actions";
import { SUB_KINDS, subscriptionFields, subsTotals, type Subscription } from "./subscriptions";

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH =
  "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "h-[41px] border-t border-black/[.07] px-3 py-0 group-first/r:border-t-0 last:pr-6";
const KWOTA = "text-right font-mono text-[12.5px] whitespace-nowrap";
const POZYCJA = "rounded-lg px-2 py-1.5 text-[13px] leading-5 font-medium text-foreground focus:bg-[#f4f4f5]";

export function SubsView({
  data,
  initialView,
}: {
  data: MoneyData;
  initialView: SubsWidok;
}) {
  const s = monthStats(data);
  const { subs } = data.subs;
  const zl = (gr: number) => formatZl(gr, data.currency);
  const [filtr, setFiltr] = useState(BEZ_FILTRA);
  const [widok, setWidok] = useState(initialView);
  const [usuwana, setUsuwana] = useState<Subscription | null>(null);
  // „nowa” albo edytowana subskrypcja
  const [okno, setOkno] = useState<Subscription | "nowa" | null>(null);
  const [importCsv, setImportCsv] = useState(false);
  const router = useRouter();
  const undoToast = useUndoToast();

  // Rodzaje z pola strony, a spoza niego tylko te, które mają subskrypcje („Inne”)
  const opcje = subscriptionFields(data.subs.fields).kategoria?.config.options ?? [];
  const rodzaje = [...new Set([...opcje.map((o) => o.label), ...subs.map((x) => x.kind.label)])];
  const rocznie = subsTotals(subs).yearly;
  const podzial = rodzaje
    .map((rodzaj) => ({ rodzaj, kolor: (SUB_KINDS[rodzaj] ?? SUB_KINDS.Inne).dot, ...subsTotals(subs.filter((x) => x.kind.label === rodzaj)) }))
    .filter((r) => r.yearly > 0)
    .sort((a, b) => b.yearly - a.yearly);

  function zmienWidok(w: SubsWidok) {
    setWidok(w);
    window.history.replaceState(null, "", w === "karty" ? "?widok=karty" : window.location.pathname);
  }

  // Wiersze w trakcie zapisu: drugie kliknięcie w zamykające się menu nie zapisuje drugi raz
  const wToku = useRef(new Set<string>());
  async function zmien(x: Subscription, akcja: () => ReturnType<typeof setSubscriptionActive>, tekst: string) {
    if (wToku.current.has(x.rowId)) return;
    wToku.current.add(x.rowId);
    const w = await akcja().catch(() => null);
    wToku.current.delete(x.rowId);
    if (!w?.ok) return void toast.error(w?.message ?? BLAD_ZAPISU);
    const { undo } = w;
    undoToast(tekst, undo && (() => undoSubscription(undo)));
  }

  const menu = (x: Subscription) => (
    // modal={false}: „Usuń” otwiera okno, a menu modalne blokowałoby kliknięcia pod nim
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Akcje: ${x.name}`} className="flex-none text-[#18181b]">
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="flex w-[220px] flex-col gap-0.5 rounded-[12px] border-[#e4e4e7] p-1.5 shadow-[0_16px_40px_rgba(16,24,40,.16)] data-[state=closed]:pointer-events-none data-[state=open]:[animation:rh-mnin_.18s_cubic-bezier(.16,1,.3,1)_both]!"
      >
        <DropdownMenuItem className={POZYCJA} onSelect={() => setOkno(x)}>
          Edytuj
        </DropdownMenuItem>
        <DropdownMenuItem
          className={POZYCJA}
          onSelect={() =>
            void zmien(
              x,
              () => setSubscriptionActive(x.rowId, !x.active),
              x.active ? `Wstrzymano „${x.name}”, nie liczy się do sum` : `Wznowiono „${x.name}”`,
            )
          }
        >
          {x.active ? "Wstrzymaj" : "Wznów"}
        </DropdownMenuItem>
        <DropdownMenuItem
          className={POZYCJA}
          onSelect={() =>
            void zmien(
              x,
              () => setSubscriptionRemind(x.rowId, !x.remind),
              `„${x.name}”: ${x.remind ? "usunięto z kalendarza" : "odnowienia w kalendarzu"}`,
            )
          }
        >
          {x.remind ? "Nie pokazuj w kalendarzu" : "Pokazuj w kalendarzu"}
        </DropdownMenuItem>
        <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
        <DropdownMenuItem className={cn(POZYCJA, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => setUsuwana(x)}>
          Usuń
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        title="Subskrypcje"
        webParent="Pieniądze"
        webParentHref="/pieniadze"
        webAction={
          <>
            <Button variant="outline" className="gap-1.5 border-black/10 bg-white has-[>svg]:px-4" onClick={() => setImportCsv(true)}>
              <Upload aria-hidden="true" className="size-[15px]" />
              Importuj z CSV
            </Button>
            <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setOkno("nowa")}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Dodaj subskrypcję
            </Button>
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={cn("flex flex-wrap items-end justify-between gap-4", WEJSCIE)}>
          <div>
            <span className="kk">:: 01 · Pieniądze · stałe płatności</span>
            <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
              Pieniądze<span className="text-[#8a8a86]"> / subskrypcje</span>
            </h2>
            <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">{subsLead(data)}</p>
          </div>
          <ViewSwitch active="subskrypcje" />
        </div>

        {/* Węższe marginesy kart, żeby „18.11 · przypomnienie dziś” zmieściło się przy 1440 px */}
        <div className={cn("[animation-delay:40ms] max-[1500px]:[&_section>*]:px-4", WEJSCIE)}>
          <MoneyReadouts items={subsReadout(data, s)} label="Odczyt stałych płatności" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-labelledby="ct-t" className={cn("rounded-[12px] border border-black/[.07] bg-white shadow-xs [animation-delay:80ms]", WEJSCIE)}>
              <div className="flex min-h-14 items-center justify-between gap-3 border-b border-black/[.07] px-6 py-2.5">
                <span id="ct-t" className="kk truncate">
                  {":: 02 · "}
                  <b>Na co idą pieniądze</b>
                  {" · miesięcznie, roczne / 12"}
                </span>
                {filtr.kind !== null ? (
                  <Button variant="ghost" size="sm" className="text-[13.5px]" onClick={() => setFiltr({ ...filtr, kind: null })}>
                    Pokaż wszystkie
                  </Button>
                ) : (
                  podzial.length > 0 && <span className="kk truncate">kliknij kategorię, żeby filtrować</span>
                )}
              </div>
              {podzial.length === 0 ? (
                <p className="m-0 px-6 py-4 text-[13px] leading-5 text-muted-foreground">Brak aktywnych subskrypcji z ceną.</p>
              ) : (
                <>
                  <div
                    role="img"
                    aria-label={podzial.map((r) => `${r.rodzaj} ${zl(r.monthly)}`).join(", ")}
                    className="mx-6 mt-5 mb-5 flex h-3 gap-0.5 overflow-hidden rounded-full bg-black/5"
                  >
                    {podzial.map((r) => (
                      <i
                        key={r.rodzaj}
                        className="block h-full origin-left animate-[rh-sgin_.9s_cubic-bezier(.16,1,.3,1)_both] rounded-[2px] transition-[flex-grow,opacity] duration-500"
                        style={{ flex: `${r.yearly} 1 0`, background: r.kolor, opacity: filtr.kind !== null && filtr.kind !== r.rodzaj ? 0.3 : 1 }}
                      />
                    ))}
                  </div>
                  <table className="w-full table-fixed border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className={TH}>Rodzaj</th>
                        <th className={TH}>Subskrypcje</th>
                        <th className={cn(TH, "w-[140px] text-right")}>Miesięcznie</th>
                        <th className={cn(TH, "w-20 text-right")}>Udział</th>
                      </tr>
                    </thead>
                    <tbody>
                      {podzial.map((r) => {
                        const wybrany = filtr.kind === r.rodzaj;
                        return (
                          <tr
                            key={r.rodzaj}
                            className={cn(
                              "group/r transition-[opacity,background-color] duration-150 hover:bg-[#fcfcfb]",
                              wybrany && "bg-[#f3f7f4] shadow-[inset_3px_0_0_#3f7350] hover:bg-[#f3f7f4]",
                              filtr.kind !== null && !wybrany && "opacity-40",
                            )}
                          >
                            <td className={TD}>
                              <button
                                type="button"
                                aria-pressed={wybrany}
                                onClick={() => setFiltr({ ...filtr, kind: wybrany ? null : r.rodzaj })}
                                className="inline-flex h-10 w-full cursor-pointer items-center rounded border-0 bg-transparent p-0 pl-3 text-left align-middle text-[#18181b] outline-none hover:text-[#2f5239] hover:underline focus-visible:shadow-focus-inset"
                              >
                                <i aria-hidden="true" className="mr-2.5 size-2 flex-none rounded-[2px]" style={{ background: r.kolor }} />
                                <span className="truncate">{r.rodzaj}</span>
                              </button>
                            </td>
                            <td className={cn(TD, "truncate text-[13px] text-muted-foreground")}>
                              {plPlural(r.active, "subskrypcja", "subskrypcje", "subskrypcji")}
                            </td>
                            <td className={cn(TD, KWOTA)}>{zl(r.monthly)}</td>
                            <td className={cn(TD, KWOTA, "text-muted-foreground")}>{`${((r.yearly / rocznie) * 100).toFixed(1).replace(".", ",")}%`}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              )}
              <p className="m-0 flex flex-wrap items-center justify-between gap-x-3 border-t border-black/[.07] px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground [&_b]:font-medium [&_b]:text-[#18181b]">
                <span>
                  {"W budżecie: "}
                  <b>{data.categories.find((c) => c.system === "fixed")?.name ?? "Stałe płatności"}</b>
                  {" · zapłacone "}
                  <b>{zl(s.fixedPaid)}</b>
                  {` · jeszcze ${zl(s.fixedLeft)} do ${dzienMies(monthBounds(data.month).to)}`}
                </span>
                <Link
                  href="/pieniadze"
                  className="rounded-sm font-sans text-[13px] font-medium text-[#3f7350] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus"
                >
                  Pulpit miesiąca →
                </Link>
              </p>
            </section>

            <div className={cn("[animation-delay:120ms]", WEJSCIE)}>
              <SubsList
                subs={subs}
                kinds={rodzaje}
                currency={data.currency}
                filter={filtr}
                onFilter={setFiltr}
                widok={widok}
                onWidok={zmienWidok}
                menu={menu}
              />
            </div>
          </div>
          <SubsSide
            data={data}
            onPause={(x) => void zmien(x, () => setSubscriptionActive(x.rowId, false), `Wstrzymano „${x.name}”`)}
            onShowClouds={() => {
              setFiltr({ ...BEZ_FILTRA, kind: "Chmura" });
              zmienWidok("tabela");
            }}
          />
        </div>
      </div>

      {usuwana && <DeleteDialog sub={usuwana} onClose={() => setUsuwana(null)} />}
      {okno && (
        <SubscriptionDialog
          data={data}
          edit={okno === "nowa" ? undefined : okno}
          onClose={() => setOkno(null)}
          // Nową widać w „Wszystkie”, a nie np. we „Wstrzymane”
          onAdded={() => setFiltr({ ...filtr, tab: "all" })}
        />
      )}
      {importCsv && (
        <CsvImportDialog
          open
          onOpenChange={(o) => !o && setImportCsv(false)}
          blockId={data.subs.blockId}
          tableName="Subskrypcje"
          fields={data.subs.fields}
          rows={data.subs.rows}
          allowNewFields={false}
          onImported={() => router.refresh()}
        />
      )}
    </div>
  );
}

// Usunięta trafia do Kosza, a „Cofnij” ją przywraca; „Wstrzymaj” to wyjście bez usuwania
function DeleteDialog({ sub, onClose }: { sub: Subscription; onClose: () => void }) {
  const [blad, setBlad] = useState("");
  const { pending, save: zapisz } = useSave();
  const undoToast = useUndoToast();

  async function wstrzymaj() {
    setBlad("");
    const w = await zapisz(() => setSubscriptionActive(sub.rowId, false));
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    const { undo } = w;
    undoToast(`Wstrzymano „${sub.name}”`, undo && (() => undoSubscription(undo)));
    onClose();
  }

  async function usun() {
    setBlad("");
    const w = await zapisz(() => deleteSubscription(sub.rowId));
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    undoToast(`Usunięto „${sub.name}”`, () => restoreRow(sub.rowId));
    onClose();
  }

  return (
    <SportDialog
      alert
      closable
      title={`Usunąć „${sub.name}”?`}
      description={`Zniknie z listy, sum i kalendarza.${sub.active ? " Jeśli tylko przestajesz płacić na jakiś czas, wybierz Wstrzymaj." : ""}`}
      pending={pending}
      onClose={onClose}
      actions={
        <>
          {sub.active && (
            <Button variant="outline" className={BTN} disabled={pending} onClick={() => void wstrzymaj()}>
              Wstrzymaj
            </Button>
          )}
          <Button className="bg-[#b42318] px-4 text-white hover:bg-[#9a1c12]" disabled={pending} onClick={() => void usun()}>
            Usuń
          </Button>
        </>
      }
    >
      {blad && (
        <p role="alert" className={FERR}>
          {blad}
        </p>
      )}
    </SportDialog>
  );
}
