"use client";

import { useState, type KeyboardEvent } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { StepDialog } from "@/components/step-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { nextRenewal } from "@/features/pages/fields";
import { DateField, FERR, FLD, LBL_12, INPUT, SEG, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { monthNameOf } from "@/features/sport/stats-model";
import { CHIP } from "@/features/today/move-dialog";
import { monthBounds } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { addTransaction, discardTransaction, updateTransaction, type TxInput } from "./actions";
import { CategoryDialog } from "./category-dialog";
import { categoryColor, categoryLimit, dayMonth, formatMoney, parseAmount, inMonth, type Account, type Category, type MoneyData, type Tx } from "./model";
import { addSubscription, undoAddSubscription } from "./subscription-actions";
import { subsTotals } from "./subscriptions";

type EntryType = "expense" | "income" | "sub" | "transfer";

// In this dialog the mockup has taller labels and larger chips than in Sport
const LABEL = cn(LBL_12, "leading-5");
const DIALOG_CHIP = cn(CHIP, "text-sm font-normal");
const PREVIEW = "flex flex-none flex-col gap-2 rounded-[8px] border border-black/[.07] bg-[#fafafa] px-3.5 py-3";
const HINT = "text-xs leading-4 text-[#52525b]";
const BAR = "block h-full transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]";

export function TransactionDialog({
  data,
  edit,
  categoryId,
  onClose,
  onSaved,
}: {
  data: MoneyData;
  // A balance correction never gets here
  edit?: Tx;
  categoryId?: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const money = (cents: number, dec?: 0 | 2) => formatMoney(cents, data.currency, dec);
  const currentMonth = data.today.slice(0, 7);
  const range = monthBounds(data.month);
  const isPast = data.month < currentMonth;
  const tomorrow = addDays(data.today, 1);
  const firstOfNext = addDays(monthBounds(currentMonth).to, 1);

  const [type, setType] = useState<EntryType>(edit && edit.kind !== "correction" ? edit.kind : "expense");
  // A trip refund is a negative expense: the dialog shows the amount without a sign, and saving gives the minus back
  const refund = edit?.kind === "expense" && edit.amount < 0;
  // A booking payment and a refund stay in their trip: the kind, category and trip cannot change
  const fromBooking = refund || (edit !== undefined && edit.bookingId !== null);
  const [amount, setAmount] = useState(edit ? (Math.abs(edit.amount) / 100).toFixed(2).replace(".", ",") : "");
  const [description, setDescription] = useState(edit?.description ?? "");
  const defaultCategoryId = edit?.categoryId ?? categoryId ?? data.categories.find((c) => c.system !== "fixed" && c.system !== "trip")?.id ?? null;
  const [pickedCategoryId, setPickedCategoryId] = useState(defaultCategoryId);
  // The category added in the "+ Nowa" dialog, before the screen refreshes
  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  const [addedCategory, setAddedCategory] = useState<Category | null>(null);
  if (addedCategory && data.categories.some((c) => c.id === addedCategory.id)) setAddedCategory(null);
  const categories = data.categories.flatMap((c) => (addedCategory && c.system === "other" ? [addedCategory, c] : [c]));
  // The chosen category is gone (undo after "+ Nowa"): the default one returns
  if (pickedCategoryId !== defaultCategoryId && !categories.some((c) => c.id === pickedCategoryId)) setPickedCategoryId(defaultCategoryId);
  const travelId = data.categories.find((c) => c.system === "trip")?.id;
  const isTravel = type === "expense" && pickedCategoryId !== null && pickedCategoryId === travelId;
  // Upcoming and ongoing from the nearest, then past ones from the last year, newest first; the edited entry keeps its
  // own
  const upcomingTrips = data.trips.filter((t) => t.end >= data.today);
  const trips = [...upcomingTrips, ...data.trips.filter((t) => t.end < data.today && (t.end >= addDays(data.today, -365) || t.id === edit?.tripId)).reverse()];
  const [tripId, setTripId] = useState(edit && edit.categoryId === travelId ? edit.tripId : (upcomingTrips[0]?.id ?? null));
  const trip = trips.find((t) => t.id === tripId);
  const [otherIncome, setOtherIncome] = useState(edit?.incomeOther ?? false);
  const [accountId, setAccountId] = useState(edit?.accountId ?? data.defaultAccountId);
  const [pickedToId, setPickedToId] = useState(edit?.toAccountId ?? null);
  const [day, setDay] = useState<IsoDate>(edit?.date ?? (isPast ? range.to : data.today));
  const [renewalDate, setRenewalDate] = useState<IsoDate>(firstOfNext);
  const [cycle, setCycle] = useState<"month" | "year">("month");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  // Adding goes in two steps (amount and description, then where), editing stays one dialog
  const [step, setStep] = useState(1);
  const { pending, save: send } = useSave();
  const undoToast = useUndoToast();

  const isTransfer = type === "transfer";
  const isSub = type === "sub";
  const parsed = parseAmount(amount);
  const cents = parsed !== null && parsed > 0 ? parsed : null;
  const signed = (cents ?? 0) * (refund ? -1 : 1);
  const noAmount = tried && cents === null;
  const noDescription = tried && !isTransfer && description.trim() === "";

  // Also the edited entry's accounts, even archived ones
  const activeAccounts = data.accounts.filter((a) => !a.archived);
  const accounts = data.accounts.filter((a) => !a.archived || a.id === edit?.accountId || a.id === edit?.toAccountId);
  const account = data.accounts.find((a) => a.id === accountId);
  // The target account always differs from the source: the chosen one, otherwise a savings one, otherwise the first
  // free one
  const free = activeAccounts.filter((a) => a.id !== accountId);
  const toId = pickedToId !== null && pickedToId !== accountId ? pickedToId : ((free.find((a) => a.kind === "savings") ?? free[0])?.id ?? null);
  const toAccount = data.accounts.find((a) => a.id === toId);

  // The category's budget in the month of the chosen date, without the edited entry
  const month = day.slice(0, 7);
  const isClosed = month < currentMonth;
  const year = month.slice(0, 4) === currentMonth.slice(0, 4) ? "" : ` ${month.slice(0, 4)}`;
  const category = categories.find((c) => c.id === pickedCategoryId);
  // "Podróże": the whole trip's budget instead, regardless of the month
  const spentBefore = isTravel
    ? (trip?.paid ?? 0) - (edit && trip && edit.tripId === trip.id ? edit.amount : 0)
    : data.totals.filter((t) => t.month === month && t.kind === "expense" && t.categoryId === pickedCategoryId).reduce((a, t) => a + t.total, 0) -
      (edit?.kind === "expense" && edit.categoryId === pickedCategoryId && edit.date.startsWith(month) ? edit.amount : 0);
  const spentAfter = spentBefore + signed;
  const budget = type === "expense" && category ? categoryLimit(data, category, month, spentAfter) : null;
  // The automatic limit of a closed month is the expenses alone, so it says nothing
  const limit = isTravel ? (trip?.budget ?? null) : budget === null || (budget.auto && isClosed) ? null : budget.limit;
  const ofLimit = (v: number) => Math.max(0, Math.min(100, (v / (limit ?? 1)) * 100));

  const fixedNow = subsTotals(data.subs.subs).monthly;
  const addedFixed = isSub ? (cents ?? 0) / (cycle === "year" ? 12 : 1) : 0;
  const fixedShare = fixedNow + addedFixed > 0 ? (fixedNow / (fixedNow + addedFixed)) * 100 : 0;

  // Today's balances of both transfer accounts: without the edited entry and after saving. An entry before the
  // account's start day does not move the balance, and on the start day only one added by hand after the balance was
  // set does, as in money_balances. Moments are compared as texts from the database, because Date loses microseconds.
  const movesBalance = (a: Account, date: IsoDate) =>
    a.startDate !== null &&
    (date > a.startDate || (date === a.startDate && (!edit || (!edit.imported && a.startSetAt !== null && edit.createdAt > a.startSetAt))));
  const balances = [account, toAccount].map((a, i) => {
    if (!a || a.startDate === null || a.balanceToday === null) return { name: a?.name ?? "—", before: null, after: null };
    const effect = !edit || !movesBalance(a, edit.date) ? 0 : edit.accountId === a.id ? -edit.amount : edit.toAccountId === a.id ? edit.amount : 0;
    const before = a.balanceToday - effect;
    return { name: a.name, before, after: before + (movesBalance(a, day) ? (cents ?? 0) * (i === 0 ? -1 : 1) : 0) };
  });
  const belowZero = balances[0].before !== null && balances[0].after !== null && balances[0].after < 0 && balances[0].after < balances[0].before;
  const beforeStart = isSub ? [] : [account, isTransfer ? toAccount : undefined].filter((a) => a && a.startDate !== null && !movesBalance(a, day));

  const shortcuts = isPast
    ? [range.to, range.from].map((date) => ({ label: dayMonth(date), date }))
    : [
        { label: "Dziś", date: data.today },
        { label: "Wczoraj", date: addDays(data.today, -1) },
      ];
  // The 1st of the next month and a month from now; on the first day of a month it is the same date
  const renewalShortcuts = [...new Set([firstOfNext, nextRenewal(data.today, "month", tomorrow)])].map((date) => ({
    label: `${Number(date.slice(8))}.${date.slice(5, 7)}`,
    date,
  }));

  const types: [EntryType, string][] = [
    ["expense", "Wydatek"],
    ["income", "Przychód"],
    ...(edit ? [] : ([["sub", "Stała płatność"], ...(activeAccounts.length > 1 ? [["transfer", "Przelew"]] : [])] as [EntryType, string][])),
  ];

  const missingField = cents === null ? "tx-amount" : !isTransfer && description.trim() === "" ? "tx-description" : null;

  function goTo(n: number) {
    setTried(false);
    setError("");
    setStep(n);
  }

  function next() {
    setTried(true);
    if (missingField) return document.getElementById(missingField)?.focus();
    goTo(2);
  }

  async function save() {
    setTried(true);
    if (cents === null || missingField) {
      if (!edit) setStep(1);
      return window.setTimeout(() => document.getElementById(missingField ?? "")?.focus());
    }
    setError("");
    const title = description.trim();

    if (isSub) {
      const result = await send(() =>
        addSubscription({ name: title, price: cents, cycle, next: renewalDate, kindId: null, remind: true, accountId }),
      );
      if (!result) return;
      if (!result.ok) return setError(result.message);
      const { id } = result;
      undoToast(`Dodano subskrypcję „${title}” · przypomnienie dzień wcześniej`, id === undefined ? undefined : () => undoAddSubscription(id));
      return onClose();
    }

    const input: TxInput = {
      kind: type,
      amount: signed,
      date: day,
      // The dialog does not show a transfer's description, so one typed earlier under another kind is not saved
      description: isTransfer ? (edit?.description ?? "") : title,
      categoryId: type === "expense" ? pickedCategoryId : null,
      incomeOther: type === "income" && otherIncome,
      accountId,
      toAccountId: isTransfer ? toId : null,
      tripId: isTravel ? tripId : null,
    };
    const savedWhere = month === data.month ? "" : ` · zapisano ${inMonth(month)}${year}`;
    const transferText = `Przelew ${money(cents)} · ${account?.name} → ${toAccount?.name}${savedWhere}`;
    if (edit) {
      const result = await send(() => updateTransaction(edit.id, input));
      if (!result) return;
      if (!result.ok) return setError(result.message);
      const before = "before" in result ? result.before : undefined;
      undoToast(isTransfer ? transferText : `Zapisano „${title}”${savedWhere}`, before && (() => updateTransaction(edit.id, before)));
    } else {
      const result = await send(() => addTransaction(input));
      if (!result) return;
      if (!result.ok) return setError(result.message);
      const { id } = result;
      undoToast(
        isTransfer ? transferText : `${type === "expense" ? "Wydatek" : "Przychód"} ${money(cents)} · ${title}${savedWhere}`,
        id === undefined ? undefined : () => discardTransaction(id),
      );
      if (id !== undefined) onSaved(id);
    }
    onClose();
  }

  const onEnter = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (!edit && step === 1) next();
    else void save();
  };

  const accountPicker = (
    <div className={cn(FLD, "flex-none")}>
      <span className={LABEL}>{isTransfer ? "Z konta" : "Konto"}</span>
      <ToggleGroup
        type="single"
        aria-label={isTransfer ? "Z konta" : "Konto"}
        value={accountId}
        onValueChange={(v) => {
          if (!v) return;
          // Choosing the target account as the source swaps them
          setPickedToId(v === toId ? accountId : toId);
          setAccountId(v);
        }}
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
  );

  const first = (
    <>
      {!(edit && isTransfer) && !fromBooking && (
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="Rodzaj"
          value={type}
          onValueChange={(v) => v && setType(v as EntryType)}
          className="w-full flex-none"
        >
          {types.map(([k, t]) => (
            <ToggleGroupItem key={k} value={k} className={cn(SEG, "flex-1")}>
              {t}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}

      <label className={cn(FLD, "flex-none")}>
        <span className={LABEL}>{isSub ? "Cena za cykl" : "Kwota"}</span>
        <span className="flex h-[52px] items-center gap-2 rounded-[12px] border border-black/10 bg-white px-3.5 focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)] has-aria-invalid:border-[#d92d20] has-aria-invalid:shadow-[0_0_0_3px_rgba(217,45,32,.12)]">
          {!isTransfer && (
            <span aria-hidden="true" className={cn("w-3.5 text-[22px] font-semibold", type === "income" || refund ? "text-[#15803d]" : "text-[#18181b]")}>
              {type === "income" || refund ? "+" : "−"}
            </span>
          )}
          <Input
            id="tx-amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={amount}
            aria-invalid={noAmount}
            aria-describedby={noAmount ? "tx-amount-error" : undefined}
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={onEnter}
            className="h-auto flex-1 rounded-none border-0 bg-transparent p-0 text-2xl font-semibold tabular-nums shadow-none focus:shadow-none aria-[invalid=true]:focus:shadow-none"
          />
          <span aria-hidden="true" className="text-muted-foreground">
            {data.currency}
          </span>
        </span>
        {noAmount && (
          <span id="tx-amount-error" role="alert" className={FERR}>
            Wpisz kwotę większą od zera, np. 24,50.
          </span>
        )}
      </label>

      {!isTransfer && (
        <label className={cn(FLD, "flex-none")}>
          <span className={LABEL}>{isSub ? "Nazwa subskrypcji" : "Opis"}</span>
          <Input
            id="tx-description"
            autoComplete="off"
            maxLength={200}
            placeholder={isSub ? "np. Netflix" : type === "expense" ? "np. Biedronka" : "np. Zlecenie Framer"}
            value={description}
            aria-invalid={noDescription}
            aria-describedby={noDescription ? "tx-description-error" : undefined}
            onChange={(e) => setDescription(e.target.value)}
            onKeyDown={onEnter}
            className={cn(INPUT, "font-sans")}
          />
          {noDescription && (
            <span id="tx-description-error" role="alert" className={FERR}>
              {isSub ? "Podaj nazwę, np. Netflix." : "Dodaj krótki opis, np. nazwę sklepu."}
            </span>
          )}
        </label>
      )}

    </>
  );
  const second = (
    <>
      {(type === "expense" || type === "income") && (
        <div className={cn(FLD, "flex-none")}>
          <span className={LABEL}>Kategoria</span>
          <div className="flex flex-wrap gap-1.5">
            <ToggleGroup
              type="single"
              aria-label="Kategoria"
              value={type === "expense" ? (pickedCategoryId ?? "") : otherIncome ? "inne" : "przychod"}
              onValueChange={(v) => v && (type === "expense" ? setPickedCategoryId(v) : setOtherIncome(v === "inne"))}
              spacing={1.5}
              // contents: "+ Nowa" wraps together with the categories
              className="contents"
            >
              {(type === "expense"
                ? categories.filter((c) => !fromBooking || c.id === edit?.categoryId)
                : [
                    { id: "przychod", name: "Przychód", color: "#15803d" },
                    { id: "inne", name: "Inne", color: "#71717a" },
                  ]
              ).map((c) => (
                <ToggleGroupItem key={c.id} value={c.id} className={cn(DIALOG_CHIP, "max-w-full gap-1.5")}>
                  <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: categoryColor(c.color) }} />
                  <span className="truncate">{c.name}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {type === "expense" && !fromBooking && (
              <Button type="button" variant="outline" className={cn(DIALOG_CHIP, "border-dashed text-[#52525b]")} onClick={() => setNewCategoryOpen(true)}>
                + Nowa
              </Button>
            )}
          </div>
        </div>
      )}

      {isTravel && (trips.length > 0 || fromBooking) && (
        <div className={cn(FLD, "flex-none")}>
          <span className={LABEL}>Wyjazd</span>
          <ToggleGroup
            type="single"
            aria-label="Wyjazd"
            value={trip?.id ?? "brak"}
            onValueChange={(v) => v && setTripId(v === "brak" ? null : v)}
            spacing={1.5}
            className="w-full flex-wrap"
          >
            {[...trips, { id: "brak", title: "bez wyjazdu" }]
              .filter((t) => !fromBooking || t.id === (trip?.id ?? "brak"))
              .map((t) => (
                <ToggleGroupItem key={t.id} value={t.id} className={cn(DIALOG_CHIP, "max-w-full")}>
                  <span className="truncate">{t.title}</span>
                </ToggleGroupItem>
              ))}
          </ToggleGroup>
          {fromBooking && <span className={HINT}>{refund ? "Zwrot zostaje" : "Płatność rezerwacji zostaje"} w swoim wyjeździe.</span>}
        </div>
      )}

      {!isSub && accountPicker}

      {isTransfer && (
        <div className={cn(FLD, "flex-none")}>
          <span className={LABEL}>Na konto</span>
          <ToggleGroup
            type="single"
            aria-label="Na konto"
            value={toId ?? ""}
            onValueChange={(v) => v && setPickedToId(v)}
            spacing={1.5}
            className="w-full flex-wrap"
          >
            {accounts
              .filter((a) => a.id !== accountId)
              .map((a) => (
                <ToggleGroupItem key={a.id} value={a.id} className={cn(DIALOG_CHIP, "max-w-full")}>
                  <span className="truncate">{a.name}</span>
                </ToggleGroupItem>
              ))}
          </ToggleGroup>
        </div>
      )}

      {isSub ? (
        <div className="grid flex-none grid-cols-[minmax(0,1fr)_auto] gap-4">
          <div className={FLD}>
            <span className={LABEL}>Następne odnowienie</span>
            <div className="flex items-center gap-2">
              <DateField value={renewalDate} onChange={setRenewalDate} today={data.today} weekStart={data.weekStart} shortcuts={[]} min={tomorrow} />
              <Shortcuts label="Szybki wybór odnowienia" value={renewalDate} options={renewalShortcuts} onChange={setRenewalDate} />
            </div>
          </div>
          <div className={FLD}>
            <span className={LABEL}>Cykl</span>
            <ToggleGroup type="single" variant="outline" aria-label="Cykl" value={cycle} onValueChange={(v) => v && setCycle(v as "month" | "year")}>
              <ToggleGroupItem value="month" className={SEG}>
                Miesięcznie
              </ToggleGroupItem>
              <ToggleGroupItem value="year" className={SEG}>
                Rocznie
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
      ) : (
        <div className={cn(FLD, "flex-none")}>
          <span className={LABEL}>Data</span>
          <div className="flex items-center gap-2">
            <DateField value={day} onChange={setDay} today={data.today} weekStart={data.weekStart} shortcuts={[]} max={data.today} />
            <Shortcuts label="Szybki wybór daty" value={day} options={shortcuts} onChange={setDay} />
          </div>
        </div>
      )}
      {beforeStart.map((a) => (
        <span key={a?.id} className={HINT}>
          {`Sprzed salda startowego konta „${a?.name}”, więc nie zmieni jego stanu.`}
        </span>
      ))}

      {isSub && (
        <>
          {accountPicker}
          <div className="flex flex-none items-center gap-2 rounded-[8px] bg-[#fdf6dc] px-3 py-2 text-[13px] leading-5 text-[#5c4605]">
            <i aria-hidden="true" className="size-2 flex-none rounded-[2px] bg-[#dcc68a]" />
            <span>
              W budżecie: kategoria <b>{data.categories.find((c) => c.system === "fixed")?.name}</b>. Każde odnowienie doda się samo jako wydatek z
              konta {`„${account?.name}”`}.
            </span>
          </div>
        </>
      )}

      {isTransfer && (
        <div role="group" aria-label="Salda po przelewie" className={PREVIEW}>
          <div className="flex flex-col gap-1.5">
            {balances.map((s, i) => (
              <div key={i} className="flex items-baseline justify-between gap-3 text-[13px] leading-[18px]">
                <span className="min-w-0 truncate">{s.name}</span>
                <span className="flex-none font-mono tabular-nums">
                  <span className="text-[#52525b]">{s.before === null ? "brak salda" : money(s.before)}</span>
                  {" → "}
                  <b>{s.after === null ? "—" : money(s.after)}</b>
                </span>
              </div>
            ))}
          </div>
          <span className={HINT}>
            {belowZero
              ? `Na koncie „${account?.name}” zejdziesz poniżej zera. Możesz zapisać mimo to.`
              : "Budżety i „Zostało do wydania” się nie zmienią."}
          </span>
        </div>
      )}

      {(isSub || limit !== null) && (
        <div role="group" aria-label={isSub ? "Stałe koszty po dodaniu" : "Budżet po zapisie"} className={PREVIEW}>
          <div className="flex items-baseline justify-between gap-3 text-[13px] leading-[18px]">
            <span className="min-w-0 truncate">
              {isSub ? "Stałe koszty:" : isTravel ? "Budżet wyjazdu: " : isClosed ? `Budżet, ${monthNameOf(month)}${year}: ` : "Budżet: "}
              {!isSub && <b>{isTravel ? trip?.title : category?.name}</b>}
            </span>
            <span className="flex-none font-mono tabular-nums">
              <b className={cn(!isSub && limit !== null && spentAfter > limit && "text-[#b42318]")}>{isSub ? money(fixedNow + addedFixed) : money(spentAfter, 0)}</b>{" "}
              <span className="text-[#52525b]">{isSub ? "/ mies." : `/ ${money(limit ?? 0, 0)}`}</span>
            </span>
          </div>
          <div aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-black/[.06]">
            <i
              className={cn(BAR, "rounded-full", isSub ? "bg-[#dcc68a]" : limit !== null && spentAfter > limit ? "bg-[#d1453b]" : "bg-[#3f7350]")}
              style={{ width: `${isSub ? fixedShare : ofLimit(Math.min(spentBefore, spentAfter))}%` }}
            />
            <i
              className={cn(BAR, "rounded-r-full bg-[repeating-linear-gradient(45deg,#3f7350_0_3px,#93bb9e_3px_6px)]")}
              style={{ width: `${isSub ? (addedFixed > 0 ? 100 - fixedShare : 0) : Math.max(0, ofLimit(spentAfter) - ofLimit(spentBefore))}%` }}
            />
          </div>
          <span className={HINT}>
            {cents === null
              ? isSub
                ? "Wpisz cenę, żeby zobaczyć stałe koszty."
                : "Wpisz kwotę, żeby zobaczyć wpływ na budżet."
              : isSub
                ? `Teraz ${money(fixedNow)} miesięcznie, po dodaniu +${money(addedFixed)}. Przypomnienie dzień wcześniej.`
                : isTravel
                  ? spentAfter > (limit ?? 0)
                    ? `Ponad budżet wyjazdu o ${money(spentAfter - (limit ?? 0))}.`
                    : `W budżecie wyjazdu zostanie ${money((limit ?? 0) - spentAfter)}. Bez wpływu na limity miesiąca.`
                  : limit !== null && spentAfter > limit
                    ? `${isClosed ? "Limit przekroczony o" : "Przekroczysz limit o"} ${money(spentAfter - limit)}.`
                    : `Zostanie ${money((limit ?? 0) - spentAfter)} ${isClosed ? "poniżej limitu" : "do końca miesiąca"}.`}
          </span>
        </div>
      )}

    </>
  );
  const saveButton = (
    <Button className="px-4" disabled={pending} onClick={() => void save()}>
      {edit ? "Zapisz zmiany" : isTransfer ? "Zapisz przelew" : isSub ? "Dodaj subskrypcję" : "Dodaj transakcję"}
    </Button>
  );

  if (!edit)
    return (
      <StepDialog
        kick={isTransfer ? "przelew" : isSub ? "stała płatność" : "transakcja"}
        step={step}
        of={2}
        title={
          step === 1
            ? isTransfer
              ? "Ile przelewasz?"
              : isSub
                ? "Co i za ile?"
                : type === "expense"
                  ? "Ile i na co?"
                  : "Ile i skąd?"
            : isTransfer
              ? "Między którymi kontami?"
              : isSub
                ? "Kiedy następna płatność?"
                : "Gdzie to zapisać?"
        }
        crumbs={[`${money(cents ?? 0)}${isTransfer ? "" : ` · ${description.trim()}`}`].slice(0, step - 1)}
        error={error || undefined}
        pending={pending}
        onStep={goTo}
        onClose={onClose}
        actions={
          step === 1 ? (
            <Button className="px-4" disabled={pending} onClick={next}>
              Dalej
            </Button>
          ) : (
            saveButton
          )
        }
      >
        {step === 1 ? first : second}
      {newCategoryOpen && (
        <CategoryDialog
          data={data}
          onClose={() => setNewCategoryOpen(false)}
          onSaved={(c) => {
            setAddedCategory(c);
            setPickedCategoryId(c.id);
          }}
        />
      )}
      </StepDialog>
    );

  return (
    <SportDialog
      title={isTransfer ? (edit ? "Edytuj przelew" : "Przelew między kontami") : edit ? "Edytuj transakcję" : isSub ? "Dodaj stałą płatność" : "Dodaj transakcję"}
      description={
        isTransfer
          ? "Zmienia salda, ale nie liczy się do wydatków ani przychodów."
          : "Zmiany od razu przeliczą budżety i saldo konta."
      }
      pending={pending}
      onClose={onClose}
      info={
        error && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[260px]")}>
            {error}
          </p>
        )
      }
      actions={saveButton}
    >
      {first}
      {second}
      {newCategoryOpen && (
        <CategoryDialog
          data={data}
          onClose={() => setNewCategoryOpen(false)}
          onSaved={(c) => {
            setAddedCategory(c);
            setPickedCategoryId(c.id);
          }}
        />
      )}
    </SportDialog>
  );
}

function Shortcuts({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: IsoDate;
  options: { label: string; date: IsoDate }[];
  onChange: (d: IsoDate) => void;
}) {
  return (
    <ToggleGroup type="single" aria-label={label} value={value} onValueChange={(v) => v && onChange(v)} spacing={1.5}>
      {options.map((o) => (
        <ToggleGroupItem key={o.date} value={o.date} className={DIALOG_CHIP}>
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
