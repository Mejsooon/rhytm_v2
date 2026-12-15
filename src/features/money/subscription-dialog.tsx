"use client";

// Okno „Dodaj / edytuj subskrypcję” (CMMoneySubsAdd): inicjały na żywo, cena i cykl, następne odnowienie, rodzaj,
// konto, przypomnienie i podsumowanie kosztu.
import { useState, type KeyboardEvent } from "react";

import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { nextRenewal } from "@/features/pages/fields";
import { DateField, FERR, FLD, LBL, POLE, SEG, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { dzienMies, formatZl, parseAmount, type MoneyData } from "./model";
import { addSubscription, undoAddSubscription, undoSubscription, updateSubscription, type SubInput } from "./subscription-actions";
import { initials, SUB_KINDS, subscriptionFields, subsTotals, type Subscription } from "./subscriptions";

const ETYKIETA = cn(LBL, "leading-5");
const CHIP_OKNA = cn(CHIP, "text-sm font-normal");

export function SubscriptionDialog({
  data,
  edit,
  onClose,
  onAdded,
}: {
  data: MoneyData;
  // Bez subskrypcji = nowa
  edit?: Subscription;
  onClose: () => void;
  onAdded?: () => void;
}) {
  const zl = (gr: number, dec?: 0 | 2) => formatZl(gr, data.currency, dec);
  const jutro = addDays(data.today, 1);
  const zaMiesiac = nextRenewal(data.today, "month", jutro);
  const rodzaje = subscriptionFields(data.subs.fields).kategoria?.config.options ?? [];
  // Aktywne konta i obecne konto subskrypcji, nawet z archiwum
  const konta = data.accounts.filter((a) => !a.archived || a.id === edit?.accountId);

  const [nazwa, setNazwa] = useState(edit?.name ?? "");
  const [cena, setCena] = useState(edit?.price ? (edit.price / 100).toFixed(2).replace(".", ",") : "");
  const [cykl, setCykl] = useState<"month" | "year">(edit?.cycle ?? "month");
  const [odnowienie, setOdnowienie] = useState<IsoDate | null>(edit ? edit.next : zaMiesiac);
  const [rodzajId, setRodzajId] = useState(edit ? edit.kind.id : (rodzaje[0]?.id ?? null));
  // null = bez przypisanego konta: okno pokazuje domyślne, ale go nie zapisuje
  const [wybraneKonto, setWybraneKonto] = useState(edit ? (konta.find((a) => a.id === edit.accountId)?.id ?? null) : data.defaultAccountId);
  const kontoId = wybraneKonto ?? data.defaultAccountId;
  const [przypomnij, setPrzypomnij] = useState(edit?.remind ?? true);
  // Błędy pól świecą dopiero po próbie zapisu
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const undoToast = useUndoToast();

  const wpisana = parseAmount(cena);
  const gr = wpisana !== null && wpisana > 0 ? wpisana : null;
  // Dzisiejsza data zostaje tylko wtedy, gdy nie zmieniono ani jej, ani cyklu
  const termin = odnowienie !== null && (odnowienie >= jutro || (odnowienie === edit?.next && cykl === edit.cycle)) ? odnowienie : null;
  const bezNazwy = proba && nazwa.trim() === "";
  const bezCeny = proba && gr === null;
  const bezDaty = proba && termin === null;

  const rodzaj = rodzaje.find((r) => r.id === rodzajId);
  const kolor = SUB_KINDS[rodzaj?.label ?? ""] ?? SUB_KINDS.Inne;
  // Z konta w archiwum nic nie schodzi: odnowienia bierze wtedy konto domyślne
  const konto = data.accounts.find((a) => a.id === kontoId && !a.archived) ?? data.accounts.find((a) => a.id === data.defaultAccountId);

  // Wstrzymana nie wchodzi do sumy także po edycji
  const rocznie = (gr ?? 0) * (cykl === "year" ? 1 : 12);
  const reszta = subsTotals(data.subs.subs.filter((s) => s.rowId !== edit?.rowId)).yearly;
  const wszystkie = Math.round((reszta + (edit?.active === false ? 0 : rocznie)) / 12);

  async function zapisz() {
    setProba(true);
    const tytul = nazwa.trim();
    if (tytul === "") return document.getElementById("sub-nazwa")?.focus();
    if (gr === null) return document.getElementById("sub-cena")?.focus();
    if (termin === null) return document.querySelector<HTMLElement>("#sub-data button")?.focus();
    setBlad("");
    const wpis: SubInput = { name: tytul, price: gr, cycle: cykl, next: termin, kindId: rodzajId, remind: przypomnij, accountId: wybraneKonto };
    if (edit) {
      const w = await wyslij(() => updateSubscription(edit.rowId, wpis));
      if (!w) return;
      if (!w.ok) return setBlad(w.message);
      const undo = "undo" in w ? w.undo : undefined;
      undoToast(`Zapisano „${tytul}”`, undo && (() => undoSubscription(undo)));
    } else {
      const w = await wyslij(() => addSubscription(wpis));
      if (!w) return;
      if (!w.ok) return setBlad(w.message);
      const { id } = w;
      undoToast(`Dodano „${tytul}” · ${zl(Math.round(rocznie / 12))} / mies.`, id === undefined ? undefined : () => undoAddSubscription(id));
      onAdded?.();
    }
    onClose();
  }

  const poEnterze = (e: KeyboardEvent) => {
    if (e.key === "Enter") void zapisz();
  };

  return (
    <SportDialog
      title={edit ? "Edytuj subskrypcję" : "Dodaj subskrypcję"}
      description="Przypomnimy dzień przed płatnością."
      pending={pending}
      onClose={onClose}
      info={
        blad && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[260px]")}>
            {blad}
          </p>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {edit ? "Zapisz zmiany" : "Dodaj"}
        </Button>
      }
    >
      <div className="flex flex-none items-start gap-3.5">
        <span
          aria-hidden="true"
          className="mt-1 grid size-[52px] flex-none place-items-center rounded-[8px] text-lg font-bold tracking-[-.02em] transition-colors duration-200"
          style={{ background: kolor.bg, color: kolor.fg }}
        >
          {initials(nazwa)}
        </span>
        <div className={cn(FLD, "flex-1")}>
          <label htmlFor="sub-nazwa" className={ETYKIETA}>
            Nazwa
          </label>
          <Input
            id="sub-nazwa"
            autoComplete="off"
            maxLength={200}
            placeholder="np. Netflix"
            value={nazwa}
            aria-invalid={bezNazwy}
            aria-describedby={bezNazwy ? "sub-nazwa-blad" : undefined}
            onChange={(e) => setNazwa(e.target.value)}
            onKeyDown={poEnterze}
            className={cn(POLE, "font-sans")}
          />
          {bezNazwy && (
            <span id="sub-nazwa-blad" role="alert" className={FERR}>
              Podaj nazwę subskrypcji.
            </span>
          )}
        </div>
      </div>

      <div className="grid flex-none grid-cols-2 gap-4">
        <div className={FLD}>
          <label htmlFor="sub-cena" className={ETYKIETA}>
            Cena
          </label>
          <span className="relative block">
            <Input
              id="sub-cena"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={cena}
              aria-invalid={bezCeny}
              aria-describedby={bezCeny ? "sub-cena-blad" : undefined}
              onChange={(e) => setCena(e.target.value)}
              onKeyDown={poEnterze}
              className={cn(POLE, "pr-9 font-sans")}
            />
            <i aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground not-italic">
              {data.currency}
            </i>
          </span>
          {bezCeny && (
            <span id="sub-cena-blad" role="alert" className={FERR}>
              Podaj cenę większą od zera, np. 29,99.
            </span>
          )}
        </div>
        <div className={FLD}>
          <span className={ETYKIETA}>Cykl</span>
          <ToggleGroup
            type="single"
            variant="outline"
            aria-label="Cykl płatności"
            value={cykl}
            onValueChange={(v) => v && setCykl(v as "month" | "year")}
            className="w-full"
          >
            <ToggleGroupItem value="month" className={cn(SEG, "flex-1")}>
              Miesięcznie
            </ToggleGroupItem>
            <ToggleGroupItem value="year" className={cn(SEG, "flex-1")}>
              Rocznie
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      <div id="sub-data" className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>Następne odnowienie</span>
        <div className="flex items-center gap-2.5">
          <DateField
            value={odnowienie}
            onChange={setOdnowienie}
            today={data.today}
            weekStart={data.weekStart}
            shortcuts={[]}
            min={jutro}
            invalid={bezDaty}
            describedBy={bezDaty ? "sub-data-blad" : undefined}
          />
          <ToggleGroup
            type="single"
            aria-label="Szybki wybór odnowienia"
            value={odnowienie ?? ""}
            onValueChange={(v) => v && setOdnowienie(v)}
            spacing={1.5}
          >
            {[
              ["Jutro", jutro],
              ["Za tydzień", addDays(data.today, 7)],
              ["Za miesiąc", zaMiesiac],
            ].map(([t, d]) => (
              <ToggleGroupItem key={t} value={d} className={CHIP_OKNA}>
                {t}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        {bezDaty && (
          <span id="sub-data-blad" role="alert" className={FERR}>
            {`Podaj datę od jutra, np. ${formatDatePl(zaMiesiac)}.`}
          </span>
        )}
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>Rodzaj</span>
        <ToggleGroup
          type="single"
          aria-label="Rodzaj"
          value={rodzajId ?? ""}
          onValueChange={(v) => v && setRodzajId(v)}
          spacing={1.5}
          className="w-full flex-wrap"
        >
          {rodzaje.map((r) => (
            <ToggleGroupItem key={r.id} value={r.id} className={cn(CHIP_OKNA, "group/rodzaj max-w-full gap-1.5")}>
              <i
                aria-hidden="true"
                className="size-2 flex-none rounded-[2px] group-data-[state=on]/rodzaj:shadow-[0_0_0_1.5px_#fff]"
                style={{ background: (SUB_KINDS[r.label] ?? SUB_KINDS.Inne).dot }}
              />
              <span className="truncate">{r.label}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>Konto</span>
        <ToggleGroup
          type="single"
          aria-label="Konto"
          value={kontoId}
          // Klik w już zaznaczone daje pustą wartość: przypina pokazane konto
          onValueChange={(v) => setWybraneKonto(v || kontoId)}
          spacing={1.5}
          className="w-full flex-wrap"
        >
          {konta.map((a) => (
            <ToggleGroupItem key={a.id} value={a.id} className={cn(CHIP_OKNA, "max-w-full")}>
              <span className="truncate">{a.name}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <SwitchRow
        label="Pokaż odnowienie w kalendarzu"
        hint={
          !przypomnij
            ? "tylko na tej liście"
            : termin !== null && termin >= jutro
              ? `przypomnienie ${dzienMies(addDays(termin, -1))}, dzień przed płatnością`
              : "dzień przed płatnością"
        }
        checked={przypomnij}
        onChange={setPrzypomnij}
      />

      <p className="m-0 -mt-1.5 flex flex-none items-center gap-2 text-[12.5px] leading-5 text-[#52525b]">
        <i aria-hidden="true" className="size-2 flex-none rounded-[2px] bg-[#a16207]" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {`W budżecie: kategoria ${data.categories.find((c) => c.system === "fixed")?.name ?? "Stałe płatności"} · każde odnowienie to transakcja z konta „${konto?.name}”`}
        </span>
      </p>

      <div
        role="group"
        aria-label="Koszt"
        className="grid flex-none grid-cols-3 gap-px overflow-hidden rounded-[8px] border border-[#f0f0f2] bg-[#f0f0f2]"
      >
        {(
          [
            ["Miesięcznie", gr === null ? null : Math.round(rocznie / 12), 2],
            ["Rocznie", gr === null ? null : rocznie, 0],
            ["Wszystkie miesięcznie", wszystkie, 2],
          ] as const
        ).map(([t, kwota, dec]) => (
          <div key={t} className="flex min-w-0 flex-col gap-0.5 bg-[#fafafa] px-3 py-2.5">
            <span className="text-xs leading-4 text-[#52525b]">{t}</span>
            <b className="font-mono text-[15px] leading-5 font-medium tabular-nums">
              {kwota === null ? "—" : <NumberTicker value={kwota} format={(v) => zl(v, dec)} />}
            </b>
          </div>
        ))}
      </div>
    </SportDialog>
  );
}
