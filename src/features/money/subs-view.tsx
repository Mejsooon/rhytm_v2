"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ellipsis, Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";

import { KpiRow } from "@/components/kpi-row";
import { PageHeading } from "@/components/page-heading";
import { SECTION_LOW_HEADING, SectionCard } from "@/components/section-card";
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
import { SAVE_ERROR, BTN, FERR, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { SEGMENT } from "./budgets";
import { formatMoney, monthStats, subsKpis, type MoneyData } from "./model";
import { ViewSwitch } from "./readouts";
import { NO_FILTER, SubsList, type SubsViewMode } from "./subs-list";
import { SubsPanels } from "./subs-panels";
import { SubscriptionDialog } from "./subscription-dialog";
import { deleteSubscription, setSubscriptionActive, setSubscriptionRemind, undoSubscription } from "./subscription-actions";
import { SUB_KINDS, subscriptionFields, subsTotals, type Subscription } from "./subscriptions";

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";
const TH =
  "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 text-left font-mono text-xs font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6 last:pr-6";
const TD = "h-12 border-t border-black/[.07] px-3 py-0 group-first/r:border-t-0 last:pr-6";
const AMOUNT = "text-right font-mono text-sm whitespace-nowrap";
const MENU_ITEM = "rounded-lg px-2 py-1.5 text-[13px] leading-5 font-medium text-foreground focus:bg-[#f4f4f5]";

export function SubsView({
  data,
  initialView,
}: {
  data: MoneyData;
  initialView: SubsViewMode;
}) {
  const s = monthStats(data);
  const { subs } = data.subs;
  const money = (cents: number) => formatMoney(cents, data.currency);
  const [filter, setFilter] = useState(NO_FILTER);
  const [view, setView] = useState(initialView);
  const [deleting, setDeleting] = useState<Subscription | null>(null);
  const [dialog, setDialog] = useState<Subscription | "new" | null>(null);
  const [importCsv, setImportCsv] = useState(false);
  const router = useRouter();
  const undoToast = useUndoToast();

  // Outside the page field's kinds only those that have subscriptions ("Inne")
  const options = subscriptionFields(data.subs.fields).categoryField?.config.options ?? [];
  const kinds = [...new Set([...options.map((o) => o.label), ...subs.map((x) => x.kind.label)])];
  const yearly = subsTotals(subs).yearly;
  const split = kinds
    .map((kind) => ({ kind, color: (SUB_KINDS[kind] ?? SUB_KINDS.Inne).dot, ...subsTotals(subs.filter((x) => x.kind.label === kind)) }))
    .filter((r) => r.yearly > 0)
    .sort((a, b) => b.yearly - a.yearly);

  function changeView(next: SubsViewMode) {
    setView(next);
    window.history.replaceState(null, "", next === "cards" ? "?widok=karty" : window.location.pathname);
  }

  // Rows being saved: a second click in a closing menu does not save twice
  const inFlight = useRef(new Set<string>());
  async function change(x: Subscription, action: () => ReturnType<typeof setSubscriptionActive>, text: string) {
    if (inFlight.current.has(x.rowId)) return;
    inFlight.current.add(x.rowId);
    const result = await action().catch(() => null);
    inFlight.current.delete(x.rowId);
    if (!result?.ok) return void toast.error(result?.message ?? SAVE_ERROR);
    const { undo } = result;
    undoToast(text, undo && (() => undoSubscription(undo)));
  }

  const menu = (x: Subscription) => (
    // modal={false}: "Usuń" opens a dialog, and a modal menu would block clicks under it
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
        <DropdownMenuItem className={MENU_ITEM} onSelect={() => setDialog(x)}>
          Edytuj
        </DropdownMenuItem>
        <DropdownMenuItem
          className={MENU_ITEM}
          onSelect={() =>
            void change(
              x,
              () => setSubscriptionActive(x.rowId, !x.active),
              x.active ? `Wstrzymano „${x.name}”, nie liczy się do sum` : `Wznowiono „${x.name}”`,
            )
          }
        >
          {x.active ? "Wstrzymaj" : "Wznów"}
        </DropdownMenuItem>
        <DropdownMenuItem
          className={MENU_ITEM}
          onSelect={() =>
            void change(
              x,
              () => setSubscriptionRemind(x.rowId, !x.remind),
              `„${x.name}”: ${x.remind ? "usunięto z kalendarza" : "odnowienia w kalendarzu"}`,
            )
          }
        >
          {x.remind ? "Nie pokazuj w kalendarzu" : "Pokazuj w kalendarzu"}
        </DropdownMenuItem>
        <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
        <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => setDeleting(x)}>
          Usuń
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        ask
        title="Subskrypcje"
        webParent="Pieniądze"
        webParentHref="/pieniadze"
        webAction={
          <>
            <Button variant="outline" className="gap-1.5 border-black/10 bg-white has-[>svg]:px-4" onClick={() => setImportCsv(true)}>
              <Upload aria-hidden="true" className="size-[15px]" />
              Importuj z CSV
            </Button>
            <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setDialog("new")}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Dodaj subskrypcję
            </Button>
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <PageHeading label="01 · Pieniądze · stałe płatności" title="Pieniądze" after="subskrypcje" spaceBelow>
          <SubsPanels
            data={data}
            onPause={(x) => void change(x, () => setSubscriptionActive(x.rowId, false), `Wstrzymano „${x.name}”`)}
            onShowClouds={() => {
              setFilter({ ...NO_FILTER, kind: "Chmura" });
              changeView("table");
            }}
          />
          <ViewSwitch active="subscriptions" />
        </PageHeading>

        <div className={cn("[animation-delay:40ms]", ENTRANCE)}>
          <KpiRow label="Odczyt stałych płatności" items={subsKpis(data, s)} />
        </div>

        <SectionCard
          num="02"
          name="Na co idą pieniądze"
          meta="miesięcznie, roczne / 12"
          className={cn("[animation-delay:80ms]", ENTRANCE, SECTION_LOW_HEADING)}
          side={
            filter.kind !== null ? (
              <Button variant="outline" size="sm" aria-label={`Usuń filtr: ${filter.kind}`} className="gap-1.5 border-black/10 bg-white text-[13px] font-normal hover:bg-[#f6f6f6]" onClick={() => setFilter({ ...filter, kind: null })}>
                <i aria-hidden="true" className="size-2 rounded-[3px]" style={{ background: (SUB_KINDS[filter.kind] ?? SUB_KINDS.Inne).dot }} />
                {filter.kind}
                <X aria-hidden="true" className="size-3.5 text-muted-foreground" />
              </Button>
            ) : (
              split.length > 0 && <span className="kk-13 truncate">kliknij kategorię, żeby filtrować</span>
            )
          }
        >
          {split.length === 0 ? (
            <p className="m-0 px-6 py-4 text-[13px] leading-5 text-muted-foreground">Brak aktywnych subskrypcji z ceną.</p>
          ) : (
            <>
              <div role="group" aria-label="Rodzaje: filtr listy" className="mx-6 mt-3 mb-3 flex h-7 gap-0.5">
                {split.map((r) => {
                  const on = filter.kind === r.kind;
                  const text = `${r.kind} · ${((r.yearly / yearly) * 100).toFixed(1).replace(".", ",")}%`;
                  return (
                    <button
                      key={r.kind}
                      type="button"
                      aria-pressed={on}
                      aria-label={text}
                      title={text}
                      className={cn(SEGMENT, filter.kind !== null && !on && "opacity-25")}
                      style={{ flex: `${r.yearly} 1 0`, background: r.color }}
                      onClick={() => setFilter({ ...filter, kind: on ? null : r.kind })}
                    />
                  );
                })}
              </div>
              <table className="w-full table-fixed border-collapse text-sm">
                <thead>
                  <tr>
                    <th className={TH}>Rodzaj</th>
                    <th className={TH}>Subskrypcje</th>
                    <th className={cn(TH, "w-[180px] text-right")}>Miesięcznie</th>
                    <th className={cn(TH, "w-24 text-right")}>Udział</th>
                  </tr>
                </thead>
                <tbody>
                  {split.map((r) => {
                    const selected = filter.kind === r.kind;
                    return (
                      <tr
                        key={r.kind}
                        className={cn(
                          "group/r transition-[opacity,background-color] duration-150 hover:bg-[#fcfcfb]",
                          selected && "bg-[#f3f7f4] shadow-[inset_3px_0_0_#3f7350] hover:bg-[#f3f7f4]",
                          filter.kind !== null && !selected && "opacity-40",
                        )}
                      >
                        <td className={TD}>
                          <button
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setFilter({ ...filter, kind: selected ? null : r.kind })}
                            className="inline-flex h-12 w-full cursor-pointer items-center rounded border-0 bg-transparent p-0 pl-3 text-left align-middle text-[#18181b] outline-none hover:text-[#2f5239] hover:underline focus-visible:shadow-focus-inset"
                          >
                            <i aria-hidden="true" className="mr-2.5 size-2 flex-none rounded-[2px]" style={{ background: r.color }} />
                            <span className="truncate">{r.kind}</span>
                          </button>
                        </td>
                        <td className={cn(TD, "truncate text-[13px] text-muted-foreground")}>{plPlural(r.active, "subskrypcja", "subskrypcje", "subskrypcji")}</td>
                        <td className={cn(TD, AMOUNT)}>{money(r.monthly)}</td>
                        <td className={cn(TD, AMOUNT, "text-muted-foreground")}>{`${((r.yearly / yearly) * 100).toFixed(1).replace(".", ",")}%`}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
          <p className="m-0 flex flex-wrap items-center justify-between gap-x-3 border-t border-black/[.07] px-6 py-3 font-mono text-xs leading-5 text-muted-foreground [&_b]:font-medium [&_b]:text-[#18181b]">
            <span>
              {"W budżecie miesiąca to kategoria "}
              <b>{data.categories.find((c) => c.system === "fixed")?.name ?? "Stałe płatności"}</b>
            </span>
            <Link
              href="/pieniadze"
              className="rounded-sm font-sans text-[13px] font-medium text-[#3f7350] no-underline underline-offset-3 outline-none hover:underline focus-visible:shadow-focus"
            >
              Pulpit miesiąca →
            </Link>
          </p>
        </SectionCard>

        <div className={cn("[animation-delay:120ms]", ENTRANCE)}>
          <SubsList subs={subs} kinds={kinds} currency={data.currency} filter={filter} onFilter={setFilter} view={view} onView={changeView} menu={menu} />
        </div>
      </div>

      {deleting && <DeleteDialog sub={deleting} onClose={() => setDeleting(null)} />}
      {dialog && (
        <SubscriptionDialog
          data={data}
          edit={dialog === "new" ? undefined : dialog}
          onClose={() => setDialog(null)}
          // A new one shows in "Wszystkie", but not, for example, in "Wstrzymane"
          onAdded={() => setFilter({ ...filter, tab: "all" })}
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

function DeleteDialog({ sub, onClose }: { sub: Subscription; onClose: () => void }) {
  const [error, setError] = useState("");
  const { pending, save } = useSave();
  const undoToast = useUndoToast();

  async function pause() {
    setError("");
    const result = await save(() => setSubscriptionActive(sub.rowId, false));
    if (!result) return;
    if (!result.ok) return setError(result.message);
    const { undo } = result;
    undoToast(`Wstrzymano „${sub.name}”`, undo && (() => undoSubscription(undo)));
    onClose();
  }

  async function remove() {
    setError("");
    const result = await save(() => deleteSubscription(sub.rowId));
    if (!result) return;
    if (!result.ok) return setError(result.message);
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
            <Button variant="outline" className={BTN} disabled={pending} onClick={() => void pause()}>
              Wstrzymaj
            </Button>
          )}
          <Button className="bg-[#b42318] px-4 text-white hover:bg-[#9a1c12]" disabled={pending} onClick={() => void remove()}>
            Usuń
          </Button>
        </>
      }
    >
      {error && (
        <p role="alert" className={FERR}>
          {error}
        </p>
      )}
    </SportDialog>
  );
}
