"use client";

import { useState, type KeyboardEvent } from "react";

import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import { StepDialog } from "@/components/step-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { nextRenewal } from "@/features/pages/fields";
import { DateField, FERR, FLD, LBL_12, INPUT, SEG, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { dayMonth, formatMoney, parseAmount, type MoneyData } from "./model";
import { addSubscription, undoAddSubscription, undoSubscription, updateSubscription, type SubInput } from "./subscription-actions";
import { initials, SUB_KINDS, subscriptionFields, subsTotals, type Subscription } from "./subscriptions";

const LABEL = cn(LBL_12, "leading-5");
const DIALOG_CHIP = cn(CHIP, "text-sm font-normal");

export function SubscriptionDialog({
  data,
  edit,
  onClose,
  onAdded,
}: {
  data: MoneyData;
  edit?: Subscription;
  onClose: () => void;
  onAdded?: () => void;
}) {
  const money = (cents: number, dec?: 0 | 2) => formatMoney(cents, data.currency, dec);
  const tomorrow = addDays(data.today, 1);
  const inOneMonth = nextRenewal(data.today, "month", tomorrow);
  const kinds = subscriptionFields(data.subs.fields).categoryField?.config.options ?? [];
  // Also the subscription's current account, even an archived one
  const accounts = data.accounts.filter((a) => !a.archived || a.id === edit?.accountId);

  const [name, setName] = useState(edit?.name ?? "");
  const [price, setPrice] = useState(edit?.price ? (edit.price / 100).toFixed(2).replace(".", ",") : "");
  const [cycle, setCycle] = useState<"month" | "year">(edit?.cycle ?? "month");
  const [renewalDate, setRenewalDate] = useState<IsoDate | null>(edit ? edit.next : inOneMonth);
  const [kindId, setKindId] = useState(edit ? edit.kind.id : (kinds[0]?.id ?? null));
  // null = no assigned account: the dialog shows the default one but does not save it
  const [pickedAccountId, setPickedAccountId] = useState(edit ? (accounts.find((a) => a.id === edit.accountId)?.id ?? null) : data.defaultAccountId);
  const accountId = pickedAccountId ?? data.defaultAccountId;
  const [remind, setRemind] = useState(edit?.remind ?? true);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  // Adding goes in three steps, editing stays one dialog
  const [step, setStep] = useState(1);
  const { pending, save: send } = useSave();
  const undoToast = useUndoToast();

  const parsed = parseAmount(price);
  const cents = parsed !== null && parsed > 0 ? parsed : null;
  // Today's date stays only when neither it nor the cycle changed
  const dueDate = renewalDate !== null && (renewalDate >= tomorrow || (renewalDate === edit?.next && cycle === edit.cycle)) ? renewalDate : null;
  const noName = tried && name.trim() === "";
  const noPrice = tried && cents === null;
  const noDate = tried && dueDate === null;

  const kind = kinds.find((r) => r.id === kindId);
  const color = SUB_KINDS[kind?.label ?? ""] ?? SUB_KINDS.Inne;
  // Nothing is charged to an archived account: renewals then take the default one
  const account = data.accounts.find((a) => a.id === accountId && !a.archived) ?? data.accounts.find((a) => a.id === data.defaultAccountId);

  // A paused one is not in the sum after an edit either
  const yearly = (cents ?? 0) * (cycle === "year" ? 1 : 12);
  const rest = subsTotals(data.subs.subs.filter((s) => s.rowId !== edit?.rowId)).yearly;
  const allMonthly = Math.round((rest + (edit?.active === false ? 0 : yearly)) / 12);

  // The first missing field and its step
  const missing: [number, () => HTMLElement | null] | null =
    name.trim() === ""
      ? [1, () => document.getElementById("sub-name")]
      : cents === null
        ? [1, () => document.getElementById("sub-price")]
        : dueDate === null
          ? [2, () => document.querySelector<HTMLElement>("#sub-date button")]
          : null;

  function goTo(n: number) {
    setTried(false);
    setError("");
    setStep(n);
  }

  function next() {
    setTried(true);
    if (missing && missing[0] <= step) return missing[1]()?.focus();
    goTo(step + 1);
  }

  async function save() {
    setTried(true);
    const title = name.trim();
    if (missing || cents === null || dueDate === null) {
      if (!missing) return;
      if (!edit) setStep(missing[0]);
      return window.setTimeout(() => missing[1]()?.focus());
    }
    setError("");
    const input: SubInput = { name: title, price: cents, cycle, next: dueDate, kindId, remind, accountId: pickedAccountId };
    if (edit) {
      const result = await send(() => updateSubscription(edit.rowId, input));
      if (!result) return;
      if (!result.ok) return setError(result.message);
      const undo = "undo" in result ? result.undo : undefined;
      undoToast(`Zapisano „${title}”`, undo && (() => undoSubscription(undo)));
    } else {
      const result = await send(() => addSubscription(input));
      if (!result) return;
      if (!result.ok) return setError(result.message);
      const { id } = result;
      undoToast(`Dodano „${title}” · ${money(Math.round(yearly / 12))} / mies.`, id === undefined ? undefined : () => undoAddSubscription(id));
      onAdded?.();
    }
    onClose();
  }

  const onEnter = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (!edit && step < 3) next();
    else void save();
  };

  const steps = [
    <>
      <div className="flex flex-none items-start gap-3.5">
        <span
          aria-hidden="true"
          className="mt-1 grid size-[52px] flex-none place-items-center rounded-[8px] text-lg font-bold tracking-[-.02em] transition-colors duration-200"
          style={{ background: color.bg, color: color.fg }}
        >
          {initials(name)}
        </span>
        <div className={cn(FLD, "flex-1")}>
          <label htmlFor="sub-name" className={LABEL}>
            Nazwa
          </label>
          <Input
            id="sub-name"
            autoComplete="off"
            maxLength={200}
            placeholder="np. Netflix"
            value={name}
            aria-invalid={noName}
            aria-describedby={noName ? "sub-name-error" : undefined}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={onEnter}
            className={cn(INPUT, "font-sans")}
          />
          {noName && (
            <span id="sub-name-error" role="alert" className={FERR}>
              Podaj nazwę subskrypcji.
            </span>
          )}
        </div>
      </div>

      <div className="grid flex-none grid-cols-2 gap-4">
        <div className={FLD}>
          <label htmlFor="sub-price" className={LABEL}>
            Cena
          </label>
          <span className="relative block">
            <Input
              id="sub-price"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={price}
              aria-invalid={noPrice}
              aria-describedby={noPrice ? "sub-price-error" : undefined}
              onChange={(e) => setPrice(e.target.value)}
              onKeyDown={onEnter}
              className={cn(INPUT, "pr-9 font-sans")}
            />
            <i aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground not-italic">
              {data.currency}
            </i>
          </span>
          {noPrice && (
            <span id="sub-price-error" role="alert" className={FERR}>
              Podaj cenę większą od zera, np. 29,99.
            </span>
          )}
        </div>
        <div className={FLD}>
          <span className={LABEL}>Cykl</span>
          <ToggleGroup
            type="single"
            variant="outline"
            aria-label="Cykl płatności"
            value={cycle}
            onValueChange={(v) => v && setCycle(v as "month" | "year")}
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

    </>,
    <>
      <div id="sub-date" className={cn(FLD, "flex-none")}>
        <span className={LABEL}>Następne odnowienie</span>
        <div className="flex items-center gap-2.5">
          <DateField
            value={renewalDate}
            onChange={setRenewalDate}
            today={data.today}
            weekStart={data.weekStart}
            shortcuts={[]}
            min={tomorrow}
            invalid={noDate}
            describedBy={noDate ? "sub-date-error" : undefined}
          />
          <ToggleGroup
            type="single"
            aria-label="Szybki wybór odnowienia"
            value={renewalDate ?? ""}
            onValueChange={(v) => v && setRenewalDate(v)}
            spacing={1.5}
          >
            {[
              ["Jutro", tomorrow],
              ["Za tydzień", addDays(data.today, 7)],
              ["Za miesiąc", inOneMonth],
            ].map(([t, d]) => (
              <ToggleGroupItem key={t} value={d} className={DIALOG_CHIP}>
                {t}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        {noDate && (
          <span id="sub-date-error" role="alert" className={FERR}>
            {`Podaj datę od jutra, np. ${formatDatePl(inOneMonth)}.`}
          </span>
        )}
      </div>

      <SwitchRow
        label="Pokaż odnowienie w kalendarzu"
        hint={
          !remind
            ? "tylko na tej liście"
            : dueDate !== null && dueDate >= tomorrow
              ? `przypomnienie ${dayMonth(addDays(dueDate, -1))}, dzień przed płatnością`
              : "dzień przed płatnością"
        }
        checked={remind}
        onChange={setRemind}
      />

    </>,
    <>
      <div className={cn(FLD, "flex-none")}>
        <span className={LABEL}>Rodzaj</span>
        <ToggleGroup
          type="single"
          aria-label="Rodzaj"
          value={kindId ?? ""}
          onValueChange={(v) => v && setKindId(v)}
          spacing={1.5}
          className="w-full flex-wrap"
        >
          {kinds.map((r) => (
            <ToggleGroupItem key={r.id} value={r.id} className={cn(DIALOG_CHIP, "group/kind max-w-full gap-1.5")}>
              <i
                aria-hidden="true"
                className="size-2 flex-none rounded-[2px] group-data-[state=on]/kind:shadow-[0_0_0_1.5px_#fff]"
                style={{ background: (SUB_KINDS[r.label] ?? SUB_KINDS.Inne).dot }}
              />
              <span className="truncate">{r.label}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={LABEL}>Konto</span>
        <ToggleGroup
          type="single"
          aria-label="Konto"
          value={accountId}
          // A click on the selected one gives an empty value: it assigns the shown account
          onValueChange={(v) => setPickedAccountId(v || accountId)}
          spacing={1.5}
          className="w-full flex-wrap"
        >
          {accounts.map((a) => (
            <ToggleGroupItem key={a.id} value={a.id} className={cn(DIALOG_CHIP, "max-w-full")}>
              <span className="truncate">{a.name}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <p className="m-0 -mt-1.5 flex flex-none items-center gap-2 text-[13px] leading-5 text-[#52525b]">
        <i aria-hidden="true" className="size-2 flex-none rounded-[2px] bg-[#dcc68a]" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {`W budżecie: kategoria ${data.categories.find((c) => c.system === "fixed")?.name ?? "Stałe płatności"} · każde odnowienie to transakcja z konta „${account?.name}”`}
        </span>
      </p>

      <div
        role="group"
        aria-label="Koszt"
        className="grid flex-none grid-cols-3 gap-px overflow-hidden rounded-[8px] border border-[#f0f0f2] bg-[#f0f0f2]"
      >
        {(
          [
            ["Miesięcznie", cents === null ? null : Math.round(yearly / 12), 2],
            ["Rocznie", cents === null ? null : yearly, 0],
            ["Wszystkie miesięcznie", allMonthly, 2],
          ] as const
        ).map(([t, amount, dec]) => (
          <div key={t} className="flex min-w-0 flex-col gap-0.5 bg-[#fafafa] px-3 py-2.5">
            <span className="text-xs leading-4 text-[#52525b]">{t}</span>
            <b className="font-mono text-[15px] leading-5 font-medium tabular-nums">
              {amount === null ? "—" : <NumberTicker value={amount} format={(v) => money(v, dec)} />}
            </b>
          </div>
        ))}
      </div>
    </>,
  ];

  if (!edit)
    return (
      <StepDialog
        kick="subskrypcja"
        step={step}
        of={3}
        title={["Co i za ile?", "Kiedy następna płatność?", "Z czego płacisz?"][step - 1]}
        crumbs={[`${name.trim()} · ${money(cents ?? 0)}`, dueDate === null ? "" : formatDatePl(dueDate)].slice(0, step - 1)}
        error={error || undefined}
        pending={pending}
        onStep={goTo}
        onClose={onClose}
        actions={
          <Button className="px-4" disabled={pending} onClick={() => (step < 3 ? next() : void save())}>
            {step < 3 ? "Dalej" : "Dodaj"}
          </Button>
        }
      >
        {steps[step - 1]}
      </StepDialog>
    );

  return (
    <SportDialog
      title="Edytuj subskrypcję"
      description="Przypomnimy dzień przed płatnością."
      pending={pending}
      onClose={onClose}
      info={
        error && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[260px]")}>
            {error}
          </p>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void save()}>
          Zapisz zmiany
        </Button>
      }
    >
      {steps[0]}
      {steps[1]}
      {steps[2]}
    </SportDialog>
  );
}
