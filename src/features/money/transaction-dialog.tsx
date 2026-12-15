"use client";

// Okno „Dodaj / edytuj transakcję” (CMMoneyAdd, CMMoneyTransfer): wydatek, przychód, stała płatność (subskrypcja)
// i przelew między kontami, z podglądem budżetu albo sald na żywo.
import { useState, type KeyboardEvent } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { nextRenewal } from "@/features/pages/fields";
import { DateField, FERR, FLD, LBL, POLE, SEG, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { nazwaMiesiaca } from "@/features/sport/stats-model";
import { CHIP } from "@/features/today/move-dialog";
import { monthBounds } from "@/features/today/model";
import { cn } from "@/lib/utils";
import { addTransaction, deleteTransactions, updateTransaction, type TxInput } from "./actions";
import { CategoryDialog } from "./category-dialog";
import { categoryLimit, dzienMies, formatZl, parseAmount, wMiesiacu, type Account, type Category, type MoneyData, type Tx } from "./model";
import { addSubscription, undoAddSubscription } from "./subscription-actions";
import { subsTotals } from "./subscriptions";

type Rodzaj = "expense" | "income" | "sub" | "transfer";

// W tym oknie makieta ma wyższe etykiety i większe chipy niż w Sporcie
const ETYKIETA = cn(LBL, "leading-5");
const CHIP_OKNA = cn(CHIP, "text-sm font-normal");
// .pvb, .clb i.add
const PODGLAD = "flex flex-none flex-col gap-2 rounded-[8px] border border-black/[.07] bg-[#fafafa] px-3.5 py-3";
const UWAGA = "text-xs leading-4 text-[#52525b]";
const PASEK = "block h-full transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]";

export function TransactionDialog({
  data,
  edit,
  categoryId,
  onClose,
  onSaved,
}: {
  data: MoneyData;
  // Podana transakcja = edycja; korekta salda tu nie trafia
  edit?: Tx;
  // Kategoria z filtra ekranu
  categoryId?: string;
  onClose: () => void;
  // Tylko nowa transakcja: jej id do podświetlenia w tabeli
  onSaved: (id: string) => void;
}) {
  const zl = (gr: number, dec?: 0 | 2) => formatZl(gr, data.currency, dec);
  const biezacy = data.today.slice(0, 7);
  const zakres = monthBounds(data.month);
  const stary = data.month < biezacy;
  const jutro = addDays(data.today, 1);
  const pierwszyNastepnego = addDays(monthBounds(biezacy).to, 1);

  const [rodzaj, setRodzaj] = useState<Rodzaj>(edit && edit.kind !== "correction" ? edit.kind : "expense");
  // Zwrot z wyjazdu to ujemny wydatek: okno pokazuje kwotę bez znaku, a zapis oddaje minus
  const zwrot = edit?.kind === "expense" && edit.amount < 0;
  // Płatność rezerwacji i zwrot zostają w swoim wyjeździe: bez zmiany rodzaju, kategorii i wyjazdu
  const zRezerwacji = zwrot || (edit !== undefined && edit.bookingId !== null);
  const [kwota, setKwota] = useState(edit ? (Math.abs(edit.amount) / 100).toFixed(2).replace(".", ",") : "");
  const [opis, setOpis] = useState(edit?.description ?? "");
  const domyslna = edit?.categoryId ?? categoryId ?? data.categories.find((c) => c.system !== "fixed" && c.system !== "trip")?.id ?? null;
  const [kategoriaId, setKategoriaId] = useState(domyslna);
  // Okno „+ Nowa” nad tym oknem i dodana w nim kategoria, zanim ekran się odświeży
  const [noweOkno, setNoweOkno] = useState(false);
  const [dodana, setDodana] = useState<Category | null>(null);
  if (dodana && data.categories.some((c) => c.id === dodana.id)) setDodana(null);
  const kategorie = data.categories.flatMap((c) => (dodana && c.system === "other" ? [dodana, c] : [c]));
  // Wybrana kategoria zniknęła („Cofnij” po „+ Nowa”): wraca domyślna
  if (kategoriaId !== domyslna && !kategorie.some((c) => c.id === kategoriaId)) setKategoriaId(domyslna);
  const podrozeId = data.categories.find((c) => c.system === "trip")?.id;
  const podroz = rodzaj === "expense" && kategoriaId !== null && kategoriaId === podrozeId;
  // Nadchodzące i trwające od najbliższego, potem minione z ostatniego roku od najnowszego; edytowany wpis zachowuje swój
  const przyszle = data.trips.filter((w) => w.end >= data.today);
  const wyjazdy = [...przyszle, ...data.trips.filter((w) => w.end < data.today && (w.end >= addDays(data.today, -365) || w.id === edit?.tripId)).reverse()];
  const [wyjazdId, setWyjazdId] = useState(edit && edit.categoryId === podrozeId ? edit.tripId : (przyszle[0]?.id ?? null));
  const wyjazd = wyjazdy.find((w) => w.id === wyjazdId);
  const [inny, setInny] = useState(edit?.incomeOther ?? false);
  const [kontoId, setKontoId] = useState(edit?.accountId ?? data.defaultAccountId);
  const [wybraneNa, setWybraneNa] = useState(edit?.toAccountId ?? null);
  const [dzien, setDzien] = useState<IsoDate>(edit?.date ?? (stary ? zakres.to : data.today));
  const [odnowienie, setOdnowienie] = useState<IsoDate>(pierwszyNastepnego);
  const [cykl, setCykl] = useState<"month" | "year">("month");
  // Puste pola świecą na czerwono dopiero po próbie zapisu
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, zapisz: wyslij } = useSave();
  const undoToast = useUndoToast();

  const przelew = rodzaj === "transfer";
  const stala = rodzaj === "sub";
  const wpisana = parseAmount(kwota);
  const gr = wpisana !== null && wpisana > 0 ? wpisana : null;
  const zeZnakiem = (gr ?? 0) * (zwrot ? -1 : 1);
  const bezKwoty = proba && gr === null;
  const bezOpisu = proba && !przelew && opis.trim() === "";

  // Aktywne konta i konta edytowanego wpisu, nawet z archiwum
  const aktywne = data.accounts.filter((a) => !a.archived);
  const konta = data.accounts.filter((a) => !a.archived || a.id === edit?.accountId || a.id === edit?.toAccountId);
  const konto = data.accounts.find((a) => a.id === kontoId);
  // Konto docelowe jest zawsze inne niż źródłowe: wybrane, inaczej oszczędnościowe, inaczej pierwsze wolne
  const wolne = aktywne.filter((a) => a.id !== kontoId);
  const naId = wybraneNa !== null && wybraneNa !== kontoId ? wybraneNa : ((wolne.find((a) => a.kind === "savings") ?? wolne[0])?.id ?? null);
  const naKonto = data.accounts.find((a) => a.id === naId);

  // Budżet kategorii w miesiącu z wybranej daty, bez edytowanego wpisu
  const miesiac = dzien.slice(0, 7);
  const zamkniety = miesiac < biezacy;
  const rok = miesiac.slice(0, 4) === biezacy.slice(0, 4) ? "" : ` ${miesiac.slice(0, 4)}`;
  const kategoria = kategorie.find((c) => c.id === kategoriaId);
  // Podróże: zamiast tego budżet całego wyjazdu, niezależnie od miesiąca
  const przed = podroz
    ? (wyjazd?.paid ?? 0) - (edit && wyjazd && edit.tripId === wyjazd.id ? edit.amount : 0)
    : data.totals.filter((t) => t.month === miesiac && t.kind === "expense" && t.categoryId === kategoriaId).reduce((a, t) => a + t.total, 0) -
      (edit?.kind === "expense" && edit.categoryId === kategoriaId && edit.date.startsWith(miesiac) ? edit.amount : 0);
  const po = przed + zeZnakiem;
  const budzet = rodzaj === "expense" && kategoria ? categoryLimit(data, kategoria, miesiac, po) : null;
  // Automatyczny limit zamkniętego miesiąca to same wydatki, więc nic nie mówi
  const limit = podroz ? (wyjazd?.budget ?? null) : budzet === null || (budzet.auto && zamkniety) ? null : budzet.limit;
  const doLimitu = (v: number) => Math.max(0, Math.min(100, (v / (limit ?? 1)) * 100));

  // Stałe koszty miesięcznie po dodaniu subskrypcji
  const stale = subsTotals(data.subs.subs).monthly;
  const doStalych = stala ? (gr ?? 0) / (cykl === "year" ? 12 : 1) : 0;
  const udzialStalych = stale + doStalych > 0 ? (stale / (stale + doStalych)) * 100 : 0;

  // Dzisiejsze salda obu kont przelewu: bez edytowanego wpisu i po zapisie. Wpis sprzed dnia startu konta salda nie rusza,
  // a w dniu startu tylko dopisany ręcznie po ustawieniu salda, jak w money_balances. Chwile porównujemy jako teksty
  // z bazy, bo Date gubi mikrosekundy.
  const ruszaSaldo = (k: Account, date: IsoDate) =>
    k.startDate !== null &&
    (date > k.startDate || (date === k.startDate && (!edit || (!edit.imported && k.startSetAt !== null && edit.createdAt > k.startSetAt))));
  const salda = [konto, naKonto].map((k, i) => {
    if (!k || k.startDate === null || k.balanceToday === null) return { nazwa: k?.name ?? "—", teraz: null, potem: null };
    const wplyw = !edit || !ruszaSaldo(k, edit.date) ? 0 : edit.accountId === k.id ? -edit.amount : edit.toAccountId === k.id ? edit.amount : 0;
    const teraz = k.balanceToday - wplyw;
    return { nazwa: k.name, teraz, potem: teraz + (ruszaSaldo(k, dzien) ? (gr ?? 0) * (i === 0 ? -1 : 1) : 0) };
  });
  const ponizejZera = salda[0].teraz !== null && salda[0].potem !== null && salda[0].potem < 0 && salda[0].potem < salda[0].teraz;
  const sprzedStartu = stala ? [] : [konto, przelew ? naKonto : undefined].filter((k) => k && k.startDate !== null && !ruszaSaldo(k, dzien));

  const skroty = stary
    ? [zakres.to, zakres.from].map((date) => ({ label: dzienMies(date), date }))
    : [
        { label: "Dziś", date: data.today },
        { label: "Wczoraj", date: addDays(data.today, -1) },
      ];
  // 1. dzień następnego miesiąca i za miesiąc; pierwszego dnia miesiąca to ta sama data
  const skrotyOdnowienia = [...new Set([pierwszyNastepnego, nextRenewal(data.today, "month", jutro)])].map((date) => ({
    label: `${Number(date.slice(8))}.${date.slice(5, 7)}`,
    date,
  }));

  const rodzaje: [Rodzaj, string][] = [
    ["expense", "Wydatek"],
    ["income", "Przychód"],
    ...(edit ? [] : ([["sub", "Stała płatność"], ...(aktywne.length > 1 ? [["transfer", "Przelew"]] : [])] as [Rodzaj, string][])),
  ];

  async function zapisz() {
    setProba(true);
    const brakuje = gr === null ? "tx-kwota" : !przelew && opis.trim() === "" ? "tx-opis" : null;
    if (gr === null || brakuje) return document.getElementById(brakuje ?? "")?.focus();
    setBlad("");
    const nazwa = opis.trim();

    if (stala) {
      const w = await wyslij(() =>
        addSubscription({ name: nazwa, price: gr, cycle: cykl, next: odnowienie, kindId: null, remind: true, accountId: kontoId }),
      );
      if (!w) return;
      if (!w.ok) return setBlad(w.message);
      const { id } = w;
      undoToast(`Dodano subskrypcję „${nazwa}” · przypomnienie dzień wcześniej`, id === undefined ? undefined : () => undoAddSubscription(id));
      return onClose();
    }

    const wpis: TxInput = {
      kind: rodzaj,
      amount: zeZnakiem,
      date: dzien,
      // Okno nie pokazuje opisu przelewu, więc wpisany wcześniej w innym rodzaju się nie zapisuje
      description: przelew ? (edit?.description ?? "") : nazwa,
      categoryId: rodzaj === "expense" ? kategoriaId : null,
      incomeOther: rodzaj === "income" && inny,
      accountId: kontoId,
      toAccountId: przelew ? naId : null,
      tripId: podroz ? wyjazdId : null,
    };
    const gdzie = miesiac === data.month ? "" : ` · zapisano ${wMiesiacu(miesiac)}${rok}`;
    const opisPrzelewu = `Przelew ${zl(gr)} · ${konto?.name} → ${naKonto?.name}${gdzie}`;
    if (edit) {
      const w = await wyslij(() => updateTransaction(edit.id, wpis));
      if (!w) return;
      if (!w.ok) return setBlad(w.message);
      const before = "before" in w ? w.before : undefined;
      undoToast(przelew ? opisPrzelewu : `Zapisano „${nazwa}”${gdzie}`, before && (() => updateTransaction(edit.id, before)));
    } else {
      const w = await wyslij(() => addTransaction(wpis));
      if (!w) return;
      if (!w.ok) return setBlad(w.message);
      const { id } = w;
      undoToast(
        przelew ? opisPrzelewu : `${rodzaj === "expense" ? "Wydatek" : "Przychód"} ${zl(gr)} · ${nazwa}${gdzie}`,
        id === undefined ? undefined : () => deleteTransactions([id]),
      );
      if (id !== undefined) onSaved(id);
    }
    onClose();
  }

  const poEnterze = (e: KeyboardEvent) => {
    if (e.key === "Enter") void zapisz();
  };

  const wyborKonta = (
    <div className={cn(FLD, "flex-none")}>
      <span className={ETYKIETA}>{przelew ? "Z konta" : "Konto"}</span>
      <ToggleGroup
        type="single"
        aria-label={przelew ? "Z konta" : "Konto"}
        value={kontoId}
        onValueChange={(v) => {
          if (!v) return;
          // Wybór konta docelowego jako źródła zamienia je miejscami
          setWybraneNa(v === naId ? kontoId : naId);
          setKontoId(v);
        }}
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
  );

  return (
    <SportDialog
      title={
        przelew ? (edit ? "Edytuj przelew" : "Przelew między kontami") : edit ? "Edytuj transakcję" : stala ? "Dodaj stałą płatność" : "Dodaj transakcję"
      }
      description={
        przelew
          ? "Zmienia salda, ale nie liczy się do wydatków ani przychodów."
          : edit
            ? "Zmiany od razu przeliczą budżety i saldo konta."
            : "Wydatek, przychód, stała płatność albo przelew."
      }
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
          {edit ? "Zapisz zmiany" : przelew ? "Zapisz przelew" : stala ? "Dodaj subskrypcję" : "Dodaj transakcję"}
        </Button>
      }
    >
      {!(edit && przelew) && !zRezerwacji && (
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="Rodzaj"
          value={rodzaj}
          onValueChange={(v) => v && setRodzaj(v as Rodzaj)}
          className="w-full flex-none"
        >
          {rodzaje.map(([k, t]) => (
            <ToggleGroupItem key={k} value={k} className={cn(SEG, "flex-1")}>
              {t}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}

      <label className={cn(FLD, "flex-none")}>
        <span className={ETYKIETA}>{stala ? "Cena za cykl" : "Kwota"}</span>
        <span className="flex h-[52px] items-center gap-2 rounded-[12px] border border-black/10 bg-white px-3.5 focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)] has-aria-invalid:border-[#d92d20] has-aria-invalid:shadow-[0_0_0_3px_rgba(217,45,32,.12)]">
          {!przelew && (
            <span aria-hidden="true" className={cn("w-3.5 text-[22px] font-semibold", rodzaj === "income" || zwrot ? "text-[#15803d]" : "text-[#18181b]")}>
              {rodzaj === "income" || zwrot ? "+" : "−"}
            </span>
          )}
          <Input
            id="tx-kwota"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={kwota}
            aria-invalid={bezKwoty}
            aria-describedby={bezKwoty ? "tx-kwota-blad" : undefined}
            onChange={(e) => setKwota(e.target.value)}
            onKeyDown={poEnterze}
            className="h-auto flex-1 rounded-none border-0 bg-transparent p-0 text-2xl font-semibold tabular-nums shadow-none focus:shadow-none aria-[invalid=true]:focus:shadow-none"
          />
          <span aria-hidden="true" className="text-muted-foreground">
            {data.currency}
          </span>
        </span>
        {bezKwoty && (
          <span id="tx-kwota-blad" role="alert" className={FERR}>
            Wpisz kwotę większą od zera, np. 24,50.
          </span>
        )}
      </label>

      {!przelew && (
        <label className={cn(FLD, "flex-none")}>
          <span className={ETYKIETA}>{stala ? "Nazwa subskrypcji" : "Opis"}</span>
          <Input
            id="tx-opis"
            autoComplete="off"
            maxLength={200}
            placeholder={stala ? "np. Netflix" : rodzaj === "expense" ? "np. Biedronka" : "np. Zlecenie Framer"}
            value={opis}
            aria-invalid={bezOpisu}
            aria-describedby={bezOpisu ? "tx-opis-blad" : undefined}
            onChange={(e) => setOpis(e.target.value)}
            onKeyDown={poEnterze}
            className={cn(POLE, "font-sans")}
          />
          {bezOpisu && (
            <span id="tx-opis-blad" role="alert" className={FERR}>
              {stala ? "Podaj nazwę, np. Netflix." : "Dodaj krótki opis, np. nazwę sklepu."}
            </span>
          )}
        </label>
      )}

      {(rodzaj === "expense" || rodzaj === "income") && (
        <div className={cn(FLD, "flex-none")}>
          <span className={ETYKIETA}>Kategoria</span>
          <div className="flex flex-wrap gap-1.5">
            <ToggleGroup
              type="single"
              aria-label="Kategoria"
              value={rodzaj === "expense" ? (kategoriaId ?? "") : inny ? "inne" : "przychod"}
              onValueChange={(v) => v && (rodzaj === "expense" ? setKategoriaId(v) : setInny(v === "inne"))}
              spacing={1.5}
              // contents: „+ Nowa” zawija się razem z kategoriami
              className="contents"
            >
              {(rodzaj === "expense"
                ? kategorie.filter((c) => !zRezerwacji || c.id === edit?.categoryId)
                : [
                    { id: "przychod", name: "Przychód", color: "#15803d" },
                    { id: "inne", name: "Inne", color: "#71717a" },
                  ]
              ).map((c) => (
                <ToggleGroupItem key={c.id} value={c.id} className={cn(CHIP_OKNA, "max-w-full gap-1.5")}>
                  <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: c.color }} />
                  <span className="truncate">{c.name}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {rodzaj === "expense" && !zRezerwacji && (
              <Button type="button" variant="outline" className={cn(CHIP_OKNA, "border-dashed text-[#52525b]")} onClick={() => setNoweOkno(true)}>
                + Nowa
              </Button>
            )}
          </div>
        </div>
      )}

      {podroz && (wyjazdy.length > 0 || zRezerwacji) && (
        <div className={cn(FLD, "flex-none")}>
          <span className={ETYKIETA}>Wyjazd</span>
          <ToggleGroup
            type="single"
            aria-label="Wyjazd"
            value={wyjazd?.id ?? "brak"}
            onValueChange={(v) => v && setWyjazdId(v === "brak" ? null : v)}
            spacing={1.5}
            className="w-full flex-wrap"
          >
            {[...wyjazdy, { id: "brak", title: "bez wyjazdu" }]
              .filter((w) => !zRezerwacji || w.id === (wyjazd?.id ?? "brak"))
              .map((w) => (
                <ToggleGroupItem key={w.id} value={w.id} className={cn(CHIP_OKNA, "max-w-full")}>
                  <span className="truncate">{w.title}</span>
                </ToggleGroupItem>
              ))}
          </ToggleGroup>
          {zRezerwacji && <span className={UWAGA}>{zwrot ? "Zwrot zostaje" : "Płatność rezerwacji zostaje"} w swoim wyjeździe.</span>}
        </div>
      )}

      {!stala && wyborKonta}

      {przelew && (
        <div className={cn(FLD, "flex-none")}>
          <span className={ETYKIETA}>Na konto</span>
          <ToggleGroup
            type="single"
            aria-label="Na konto"
            value={naId ?? ""}
            onValueChange={(v) => v && setWybraneNa(v)}
            spacing={1.5}
            className="w-full flex-wrap"
          >
            {konta
              .filter((a) => a.id !== kontoId)
              .map((a) => (
                <ToggleGroupItem key={a.id} value={a.id} className={cn(CHIP_OKNA, "max-w-full")}>
                  <span className="truncate">{a.name}</span>
                </ToggleGroupItem>
              ))}
          </ToggleGroup>
        </div>
      )}

      {stala ? (
        <div className="grid flex-none grid-cols-[minmax(0,1fr)_auto] gap-4">
          <div className={FLD}>
            <span className={ETYKIETA}>Następne odnowienie</span>
            <div className="flex items-center gap-2">
              <DateField value={odnowienie} onChange={setOdnowienie} today={data.today} weekStart={data.weekStart} shortcuts={[]} min={jutro} />
              <Skroty label="Szybki wybór odnowienia" value={odnowienie} options={skrotyOdnowienia} onChange={setOdnowienie} />
            </div>
          </div>
          <div className={FLD}>
            <span className={ETYKIETA}>Cykl</span>
            <ToggleGroup type="single" variant="outline" aria-label="Cykl" value={cykl} onValueChange={(v) => v && setCykl(v as "month" | "year")}>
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
          <span className={ETYKIETA}>Data</span>
          <div className="flex items-center gap-2">
            <DateField value={dzien} onChange={setDzien} today={data.today} weekStart={data.weekStart} shortcuts={[]} max={data.today} />
            <Skroty label="Szybki wybór daty" value={dzien} options={skroty} onChange={setDzien} />
          </div>
        </div>
      )}
      {sprzedStartu.map((k) => (
        <span key={k?.id} className={UWAGA}>
          {`Sprzed salda startowego konta „${k?.name}”, więc nie zmieni jego stanu.`}
        </span>
      ))}

      {stala && (
        <>
          {wyborKonta}
          <div className="flex flex-none items-center gap-2 rounded-[8px] bg-[#fdf6dc] px-3 py-2 text-[13px] leading-5 text-[#5c4605]">
            <i aria-hidden="true" className="size-2 flex-none rounded-[2px] bg-[#a16207]" />
            <span>
              W budżecie: kategoria <b>{data.categories.find((c) => c.system === "fixed")?.name}</b>. Każde odnowienie doda się samo jako wydatek z
              konta {`„${konto?.name}”`}.
            </span>
          </div>
        </>
      )}

      {przelew && (
        <div role="group" aria-label="Salda po przelewie" className={PODGLAD}>
          <div className="flex flex-col gap-1.5">
            {salda.map((s, i) => (
              <div key={i} className="flex items-baseline justify-between gap-3 text-[13px] leading-[18px]">
                <span className="min-w-0 truncate">{s.nazwa}</span>
                <span className="flex-none font-mono tabular-nums">
                  <span className="text-[#52525b]">{s.teraz === null ? "brak salda" : zl(s.teraz)}</span>
                  {" → "}
                  <b>{s.potem === null ? "—" : zl(s.potem)}</b>
                </span>
              </div>
            ))}
          </div>
          <span className={UWAGA}>
            {ponizejZera
              ? `Na koncie „${konto?.name}” zejdziesz poniżej zera. Możesz zapisać mimo to.`
              : "Budżety i „Zostało do wydania” się nie zmienią."}
          </span>
        </div>
      )}

      {(stala || limit !== null) && (
        <div role="group" aria-label={stala ? "Stałe koszty po dodaniu" : "Budżet po zapisie"} className={PODGLAD}>
          <div className="flex items-baseline justify-between gap-3 text-[13px] leading-[18px]">
            <span className="min-w-0 truncate">
              {stala ? "Stałe koszty:" : podroz ? "Budżet wyjazdu: " : zamkniety ? `Budżet, ${nazwaMiesiaca(miesiac)}${rok}: ` : "Budżet: "}
              {!stala && <b>{podroz ? wyjazd?.title : kategoria?.name}</b>}
            </span>
            <span className="flex-none font-mono tabular-nums">
              <b className={cn(!stala && limit !== null && po > limit && "text-[#b42318]")}>{stala ? zl(stale + doStalych) : zl(po, 0)}</b>{" "}
              <span className="text-[#52525b]">{stala ? "/ mies." : `/ ${zl(limit ?? 0, 0)}`}</span>
            </span>
          </div>
          <div aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-black/[.06]">
            <i
              className={cn(PASEK, "rounded-full", stala ? "bg-[#a16207]" : limit !== null && po > limit ? "bg-[#d1453b]" : "bg-[#3f7350]")}
              style={{ width: `${stala ? udzialStalych : doLimitu(Math.min(przed, po))}%` }}
            />
            <i
              className={cn(PASEK, "rounded-r-full bg-[repeating-linear-gradient(45deg,#3f7350_0_3px,#93bb9e_3px_6px)]")}
              style={{ width: `${stala ? (doStalych > 0 ? 100 - udzialStalych : 0) : Math.max(0, doLimitu(po) - doLimitu(przed))}%` }}
            />
          </div>
          <span className={UWAGA}>
            {gr === null
              ? stala
                ? "Wpisz cenę, żeby zobaczyć stałe koszty."
                : "Wpisz kwotę, żeby zobaczyć wpływ na budżet."
              : stala
                ? `Teraz ${zl(stale)} miesięcznie, po dodaniu +${zl(doStalych)}. Przypomnienie dzień wcześniej.`
                : podroz
                  ? po > (limit ?? 0)
                    ? `Ponad budżet wyjazdu o ${zl(po - (limit ?? 0))}.`
                    : `W budżecie wyjazdu zostanie ${zl((limit ?? 0) - po)}. Bez wpływu na limity miesiąca.`
                  : limit !== null && po > limit
                    ? `${zamkniety ? "Limit przekroczony o" : "Przekroczysz limit o"} ${zl(po - limit)}.`
                    : `Zostanie ${zl((limit ?? 0) - po)} ${zamkniety ? "poniżej limitu" : "do końca miesiąca"}.`}
          </span>
        </div>
      )}

      {noweOkno && (
        <CategoryDialog
          data={data}
          onClose={() => setNoweOkno(false)}
          onSaved={(c) => {
            setDodana(c);
            setKategoriaId(c.id);
          }}
        />
      )}
    </SportDialog>
  );
}

// Chipy z datami obok pola daty (.dt-r .chips)
function Skroty({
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
        <ToggleGroupItem key={o.date} value={o.date} className={CHIP_OKNA}>
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
