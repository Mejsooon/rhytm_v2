"use client";

import { useState, type KeyboardEvent } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { DateField, FERR, FLD, LBL_12, INPUT, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { removeAccount, saveAccount, undoAccount } from "./actions";
import { dayMonth, formatMoney, parseAmount, type Account, type MoneyData } from "./model";

const LABEL = cn(LBL_12, "leading-5");
const HINT = "text-xs leading-4 text-[#52525b]";
const KIND_LABELS: [Account["kind"], string][] = [
  ["own", "Osobiste"],
  ["card", "Karta"],
  ["cash", "Gotówka"],
  ["savings", "Oszczędności"],
];

export function AccountDialog({
  data,
  account,
  onClose,
  onCorrection,
}: {
  data: MoneyData;
  account?: Account;
  onClose: () => void;
  onCorrection?: (id: string) => void;
}) {
  const money = (cents: number) => formatMoney(cents, data.currency);
  // Today's balance in an older month too, because a correction is dated today
  const currentBalance = account?.balanceToday ?? null;
  const wasDefault = account?.id === data.defaultAccountId;

  const [name, setName] = useState(account?.name ?? "");
  const [kind, setKind] = useState<Account["kind"]>(account?.kind ?? "own");
  const [bank, setBank] = useState(account?.bank ?? "");
  const [balance, setBalance] = useState(currentBalance === null ? "" : (currentBalance / 100).toFixed(2).replace(".", ","));
  const [day, setDay] = useState<IsoDate>(data.today);
  const [isDefault, setIsDefault] = useState(wasDefault);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const { pending, save: send } = useSave();
  const undoToast = useUndoToast();

  const trimmed = name.trim();
  const taken = data.accounts.some((a) => a.id !== account?.id && a.name.trim().toLowerCase() === trimmed.toLowerCase());
  const isEmpty = balance.trim() === "";
  const amount = parseAmount(balance);
  const balanceInvalid = isEmpty ? currentBalance !== null : amount === null;
  const difference = currentBalance !== null && amount !== null ? amount - currentBalance : 0;
  const nameError = tried && (trimmed === "" || taken);
  const balanceError = tried && balanceInvalid;

  async function save() {
    setTried(true);
    if (trimmed === "" || taken) return document.getElementById("account-name")?.focus();
    if (balanceInvalid) return document.getElementById("account-balance")?.focus();
    setError("");
    const result = await send(() =>
      saveAccount({
        id: account?.id,
        name: trimmed,
        kind,
        bank: bank.trim(),
        isDefault,
        // An unchanged balance is not sent: if a transaction arrived in the meantime, the database would save a
        // needless correction
        balance: currentBalance !== null && difference === 0 ? null : amount,
        startDate: currentBalance === null && !isEmpty ? day : null,
      }),
    );
    if (!result) return;
    if (!result.ok) return setError(result.message);
    const undo = "undo" in result ? result.undo : undefined;
    undoToast(
      difference !== 0
        ? `Saldo „${trimmed}”: ${money(amount ?? 0)} · korekta ${difference > 0 ? "+" : ""}${money(difference)}`
        : `${account ? "Zapisano" : "Dodano"} konto „${trimmed}”`,
      undo === undefined ? undefined : () => undoAccount(undo),
    );
    const correctionId = (undo as { correction_id?: string | null } | undefined)?.correction_id;
    if (correctionId) onCorrection?.(correctionId);
    onClose();
  }

  async function remove(a: Account) {
    setError("");
    const result = await send(() => removeAccount(a.id));
    if (!result) return;
    if (!result.ok) return setError(result.message);
    const undo = "undo" in result ? result.undo : undefined;
    const archived = ("archived" in result ? result.archived : undefined) ?? a.hasTx;
    undoToast(
      archived ? `Zarchiwizowano konto „${a.name}” · transakcje zostają` : `Usunięto konto „${a.name}”`,
      undo === undefined ? undefined : () => undoAccount(undo),
    );
    onClose();
  }

  const onEnter = (e: KeyboardEvent) => {
    if (e.key === "Enter") void save();
  };

  return (
    <SportDialog
      title={account ? `Konto „${account.name}”` : "Nowe konto"}
      description={account ? "Nazwa, typ i saldo." : "Prowadzisz je ręcznie. Aplikacja nie łączy się z bankiem."}
      pending={pending}
      onClose={onClose}
      info={
        account &&
        data.accounts.filter((a) => !a.archived).length > 1 && (
          <Button variant="ghost" className="mr-auto px-4 text-[#b42318] hover:text-[#b42318]" disabled={pending} onClick={() => void remove(account)}>
            {account.hasTx ? "Archiwizuj" : "Usuń konto"}
          </Button>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void save()}>
          {account ? "Zapisz zmiany" : "Dodaj konto"}
        </Button>
      }
    >
      <div className={cn(FLD, "flex-none")}>
        <label htmlFor="account-name" className={LABEL}>Nazwa</label>
        <Input
          id="account-name"
          autoComplete="off"
          maxLength={60}
          placeholder="np. Konto osobiste"
          value={name}
          aria-invalid={nameError}
          aria-describedby={nameError ? "account-name-error" : undefined}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={onEnter}
          className={cn(INPUT, "font-sans")}
        />
        {nameError && (
          <span id="account-name-error" role="alert" className={FERR}>
            {taken ? "Masz już konto o tej nazwie." : "Podaj nazwę konta."}
          </span>
        )}
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={LABEL}>Typ</span>
        <ToggleGroup
          type="single"
          aria-label="Typ konta"
          value={kind}
          onValueChange={(v) => v && setKind(v as Account["kind"])}
          spacing={1.5}
          className="w-full flex-wrap"
        >
          {KIND_LABELS.map(([k, t]) => (
            <ToggleGroupItem key={k} value={k} className={cn(CHIP, "text-sm font-normal")}>
              {t}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className={cn(FLD, "flex-none")}>
        <label htmlFor="account-bank" className={LABEL}>Bank albo podpis (opcjonalnie)</label>
        <Input
          id="account-bank"
          autoComplete="off"
          maxLength={60}
          placeholder="np. PKO"
          value={bank}
          onChange={(e) => setBank(e.target.value)}
          onKeyDown={onEnter}
          className={cn(INPUT, "font-sans")}
        />
      </div>

      <div className={cn("grid flex-none gap-4", currentBalance === null && "grid-cols-2")}>
        <div className={FLD}>
          <label htmlFor="account-balance" className={LABEL}>
            {currentBalance === null ? "Saldo" : data.month < data.today.slice(0, 7) ? `Saldo dziś, ${dayMonth(data.today)}` : "Saldo teraz"}
          </label>
          <span className="relative block">
            <Input
              id="account-balance"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={balance}
              aria-invalid={balanceError}
              aria-describedby={balanceError ? "account-balance-error" : "account-balance-hint"}
              onChange={(e) => setBalance(e.target.value)}
              onKeyDown={onEnter}
              className={cn(INPUT, "pr-9 font-sans")}
            />
            <i aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground not-italic">
              {data.currency}
            </i>
          </span>
          {balanceError && (
            <span id="account-balance-error" role="alert" className={FERR}>
              Wpisz kwotę, np. 1250,40.
            </span>
          )}
        </div>
        {currentBalance === null && (
          <div className={cn(FLD, "items-start")}>
            <span className={LABEL}>Stan na dzień</span>
            <DateField
              value={day}
              onChange={setDay}
              today={data.today}
              weekStart={data.weekStart}
              shortcuts={[
                { label: "Dziś", date: data.today },
                { label: "Wczoraj", date: addDays(data.today, -1) },
              ]}
              max={data.today}
            />
          </div>
        )}
      </div>
      <span id="account-balance-hint" className={HINT}>
        {currentBalance !== null
          ? difference !== 0
            ? `Różnica ${difference > 0 ? "+" : ""}${money(difference)} zapisze się dziś jako korekta. Nie liczy się do wydatków ani budżetów.`
            : "Gdy kwota różni się od tej w banku, wpisz prawdziwą. Zapiszemy korektę."
          : isEmpty
            ? "Możesz pominąć saldo i ustawić je później."
            : "Od tego dnia saldo zmieniają transakcje, odnowienia i przelewy."}
      </span>

      <SwitchRow
        end
        label="Konto domyślne"
        hint={`Zaznaczone od razu przy nowej transakcji.${wasDefault ? " Zmienisz to na innym koncie." : ""}`}
        checked={isDefault}
        disabled={wasDefault}
        onChange={setIsDefault}
      />
      {error && (
        <p role="alert" className={cn(FERR, "flex-none")}>
          {error}
        </p>
      )}
    </SportDialog>
  );
}
