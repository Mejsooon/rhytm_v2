"use client";

// Okno konta (CMMoneyAccount): nazwa, typ, podpis, saldo i konto domyślne. Zmiana ustawionego salda zapisuje korektę z dziś.
import { useState, type KeyboardEvent } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { DateField, FERR, FLD, LBL, POLE, SportDialog, SwitchRow, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { removeAccount, saveAccount, undoAccount } from "./actions";
import { dzienMies, formatZl, parseAmount, type Account, type MoneyData } from "./model";

const ETYKIETA = cn(LBL, "leading-5");
const UWAGA = "text-xs leading-4 text-[#52525b]";
const TYPY: [Account["kind"], string][] = [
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
  // Bez konta = nowe
  account?: Account;
  onClose: () => void;
  // Id zapisanej korekty do podświetlenia w tabeli
  onCorrection?: (id: string) => void;
}) {
  const zl = (gr: number) => formatZl(gr, data.currency);
  // Saldo dzisiejsze także w starszym miesiącu, bo korekta ma datę dzisiejszą
  const teraz = account?.balanceToday ?? null;
  const domyslne = account?.id === data.defaultAccountId;

  const [nazwa, setNazwa] = useState(account?.name ?? "");
  const [typ, setTyp] = useState<Account["kind"]>(account?.kind ?? "own");
  const [bank, setBank] = useState(account?.bank ?? "");
  const [saldo, setSaldo] = useState(teraz === null ? "" : (teraz / 100).toFixed(2).replace(".", ","));
  const [dzien, setDzien] = useState<IsoDate>(data.today);
  const [glowne, setGlowne] = useState(domyslne);
  // Błędy pól świecą dopiero po próbie zapisu
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const undoToast = useUndoToast();

  const wpisana = nazwa.trim();
  const zajeta = data.accounts.some((a) => a.id !== account?.id && a.name.trim().toLowerCase() === wpisana.toLowerCase());
  const puste = saldo.trim() === "";
  const kwota = parseAmount(saldo);
  const zleSaldo = puste ? teraz !== null : kwota === null;
  const roznica = teraz !== null && kwota !== null ? kwota - teraz : 0;
  const bladNazwy = proba && (wpisana === "" || zajeta);
  const bladSalda = proba && zleSaldo;

  async function zapisz() {
    setProba(true);
    if (wpisana === "" || zajeta) return document.getElementById("konto-nazwa")?.focus();
    if (zleSaldo) return document.getElementById("konto-saldo")?.focus();
    setBlad("");
    const w = await wyslij(() =>
      saveAccount({
        id: account?.id,
        name: wpisana,
        kind: typ,
        bank: bank.trim(),
        isDefault: glowne,
        // Niezmienione saldo się nie wysyła: gdyby w międzyczasie doszła transakcja, baza zapisałaby zbędną korektę
        balance: teraz !== null && roznica === 0 ? null : kwota,
        startDate: teraz === null && !puste ? dzien : null,
      }),
    );
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    const undo = "undo" in w ? w.undo : undefined;
    undoToast(
      roznica !== 0
        ? `Saldo „${wpisana}”: ${zl(kwota ?? 0)} · korekta ${roznica > 0 ? "+" : ""}${zl(roznica)}`
        : `${account ? "Zapisano" : "Dodano"} konto „${wpisana}”`,
      undo === undefined ? undefined : () => undoAccount(undo),
    );
    const korekta = (undo as { correction_id?: string | null } | undefined)?.correction_id;
    if (korekta) onCorrection?.(korekta);
    onClose();
  }

  async function usun(a: Account) {
    setBlad("");
    const w = await wyslij(() => removeAccount(a.id));
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    const undo = "undo" in w ? w.undo : undefined;
    const archiwum = ("archived" in w ? w.archived : undefined) ?? a.hasTx;
    undoToast(
      archiwum ? `Zarchiwizowano konto „${a.name}” · transakcje zostają` : `Usunięto konto „${a.name}”`,
      undo === undefined ? undefined : () => undoAccount(undo),
    );
    onClose();
  }

  const poEnterze = (e: KeyboardEvent) => {
    if (e.key === "Enter") void zapisz();
  };

  return (
    <SportDialog
      title={account ? `Konto „${account.name}”` : "Nowe konto"}
      description={account ? "Nazwa, typ i saldo." : "Prowadzisz je ręcznie. Aplikacja nie łączy się z bankiem."}
      pending={pending}
      onClose={onClose}
      info={
        // Ostatnie aktywne konto musi zostać
        account &&
        data.accounts.filter((a) => !a.archived).length > 1 && (
          <Button variant="ghost" className="mr-auto px-4 text-[#b42318] hover:text-[#b42318]" disabled={pending} onClick={() => void usun(account)}>
            {account.hasTx ? "Archiwizuj" : "Usuń konto"}
          </Button>
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {account ? "Zapisz zmiany" : "Dodaj konto"}
        </Button>
      }
    >
      <div className={cn(FLD, "flex-none")}>
        <label htmlFor="konto-nazwa" className={ETYKIETA}>Nazwa</label>
        <Input
          id="konto-nazwa"
          autoComplete="off"
          maxLength={60}
          placeholder="np. Konto osobiste"
          value={nazwa}
          aria-invalid={bladNazwy}
          aria-describedby={bladNazwy ? "konto-nazwa-blad" : undefined}
          onChange={(e) => setNazwa(e.target.value)}
          onKeyDown={poEnterze}
          className={cn(POLE, "font-sans")}
        />
        {bladNazwy && (
          <span id="konto-nazwa-blad" role="alert" className={FERR}>
            {zajeta ? "Masz już konto o tej nazwie." : "Podaj nazwę konta."}
          </span>
        )}
      </div>

      <div className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>Typ</span>
        <ToggleGroup
          type="single"
          aria-label="Typ konta"
          value={typ}
          onValueChange={(v) => v && setTyp(v as Account["kind"])}
          spacing={1.5}
          className="w-full flex-wrap"
        >
          {TYPY.map(([k, t]) => (
            <ToggleGroupItem key={k} value={k} className={cn(CHIP, "text-sm font-normal")}>
              {t}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className={cn(FLD, "flex-none")}>
        <label htmlFor="konto-bank" className={ETYKIETA}>Bank albo podpis (opcjonalnie)</label>
        <Input
          id="konto-bank"
          autoComplete="off"
          maxLength={60}
          placeholder="np. PKO"
          value={bank}
          onChange={(e) => setBank(e.target.value)}
          onKeyDown={poEnterze}
          className={cn(POLE, "font-sans")}
        />
      </div>

      <div className={cn("grid flex-none gap-4", teraz === null && "grid-cols-2")}>
        <div className={FLD}>
          <label htmlFor="konto-saldo" className={ETYKIETA}>
            {teraz === null ? "Saldo" : data.month < data.today.slice(0, 7) ? `Saldo dziś, ${dzienMies(data.today)}` : "Saldo teraz"}
          </label>
          <span className="relative block">
            <Input
              id="konto-saldo"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={saldo}
              aria-invalid={bladSalda}
              aria-describedby={bladSalda ? "konto-saldo-blad" : "konto-saldo-opis"}
              onChange={(e) => setSaldo(e.target.value)}
              onKeyDown={poEnterze}
              className={cn(POLE, "pr-9 font-sans")}
            />
            <i aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground not-italic">
              {data.currency}
            </i>
          </span>
          {bladSalda && (
            <span id="konto-saldo-blad" role="alert" className={FERR}>
              Wpisz kwotę, np. 1250,40.
            </span>
          )}
        </div>
        {teraz === null && (
          <div className={cn(FLD, "items-start")}>
            <span className={ETYKIETA}>Stan na dzień</span>
            <DateField
              value={dzien}
              onChange={setDzien}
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
      <span id="konto-saldo-opis" className={UWAGA}>
        {teraz !== null
          ? roznica !== 0
            ? `Różnica ${roznica > 0 ? "+" : ""}${zl(roznica)} zapisze się dziś jako korekta. Nie liczy się do wydatków ani budżetów.`
            : "Gdy kwota różni się od tej w banku, wpisz prawdziwą. Zapiszemy korektę."
          : puste
            ? "Możesz pominąć saldo i ustawić je później."
            : "Od tego dnia saldo zmieniają transakcje, odnowienia i przelewy."}
      </span>

      <SwitchRow
        end
        label="Konto domyślne"
        hint={`Zaznaczone od razu przy nowej transakcji.${domyslne ? " Zmienisz to na innym koncie." : ""}`}
        checked={glowne}
        disabled={domyslne}
        onChange={setGlowne}
      />
      {blad && (
        <p role="alert" className={cn(FERR, "flex-none")}>
          {blad}
        </p>
      )}
    </SportDialog>
  );
}
