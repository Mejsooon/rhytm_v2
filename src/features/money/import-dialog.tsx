"use client";

// Okno „Importuj wyciąg”: plik CSV z banku → konto i kolumny → podgląd z wyborem wierszy, kategorii i przelewów.
import { memo, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { CSV_MAX_BYTES } from "@/features/pages/csv";
import { plPlural } from "@/features/sport/model";
import { BLAD_ZAPISU, FERR, FLD, LBL, SportDialog, useSave, useUndoToast } from "@/features/sport/sport-dialog";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { importStatement, loadKnown, undoImport } from "./import-actions";
import { dzienMies, formatZl, type MoneyData } from "./model";
import { decodeStatement, matchRows, MAX_WIERSZY, readStatement, toImportRows, type Columns, type ImportRow, type Statement } from "./statement";
import { renewalsBetween } from "./subscriptions";

type Porownanie = ReturnType<typeof matchRows>[number];
// cel: „kat:<id>” = wydatek, „konto:<id>” = przelew, pusty = przychód
type Wybor = { on: boolean; cel: string };

const KROKI = ["Plik", "Konto i kolumny", "Podgląd"];
const ILE = 200;
const ETYKIETA = cn(LBL, "leading-5");
const TABELA = "flex-none overflow-hidden rounded-[8px] border border-black/[.07] bg-white";
const TH =
  "sticky top-0 z-[1] h-9 bg-[#fafafa] px-2 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase shadow-[inset_0_-1px_0_rgba(0,0,0,.07)] first:pl-3.5 last:pr-3.5";
const TD = "h-11 border-t border-black/[.07] px-2 py-1 align-middle group-first/t:border-t-0 first:pl-3.5 last:pr-3.5";
const LISTA =
  "w-full cursor-pointer appearance-none truncate rounded-[6px] border border-black/10 bg-white pr-7 pl-2.5 text-[#18181b] outline-none hover:border-[#c4c4cc] focus-visible:border-[#3f7350] focus-visible:shadow-[0_0_0_3px_rgba(63,115,80,.15)] disabled:cursor-default disabled:opacity-50";
const STRZALKA = "pointer-events-none absolute top-1/2 right-1.5 size-3.5 -translate-y-1/2 text-muted-foreground";

export function ImportDialog({
  data,
  onClose,
  onFixBalance,
}: {
  data: MoneyData;
  onClose: () => void;
  // „Popraw saldo” z komunikatu po zapisie
  onFixBalance: (accountId: string) => void;
}) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const { pending, zapisz: wyslij } = useSave();
  const plikRef = useRef<HTMLInputElement>(null);
  const [krok, setKrok] = useState(0);
  const [plik, setPlik] = useState<{ nazwa: string; wyciag: Statement } | null>(null);
  const [kolumny, setKolumny] = useState<Columns>({ date: -1, description: -1, amount: -1 });
  const [kontoId, setKontoId] = useState(data.defaultAccountId);
  const [porownanie, setPorownanie] = useState<Porownanie[]>([]);
  const [wybory, setWybory] = useState<Wybor[]>([]);
  // Jeden na podgląd, także przy ponownym zapisie po błędzie
  const [importId, setImportId] = useState("");
  const [wszystkie, setWszystkie] = useState(false);
  const [sprawdza, setSprawdza] = useState(false);
  const [blad, setBlad] = useState("");
  // Dzień otwarcia okna: zmiana daty o północy nie przestawia wierszy pod zaznaczeniami
  const [dzis] = useState(data.today);

  const zl = (gr: number) => formatZl(gr, data.currency);
  const konta = data.accounts.filter((a) => !a.archived);
  const konto = data.accounts.find((a) => a.id === kontoId);
  const { rows, skipped } = useMemo(
    () => (plik ? toImportRows(plik.wyciag, kolumny, dzis, data.currency) : { rows: [], skipped: [] }),
    [plik, kolumny, dzis, data.currency],
  );

  async function wczytaj(f: File | undefined) {
    if (!f) return;
    setBlad("");
    if (f.size > CSV_MAX_BYTES) return setBlad("Plik jest większy niż 1 MB.");
    const bajty = await f.arrayBuffer().catch(() => null);
    if (!bajty) return setBlad("Nie udało się odczytać pliku.");
    const wyciag = readStatement(decodeStatement(bajty));
    if (!wyciag) return setBlad("Potrzebny jest wiersz nagłówka z datą i jedną kolumną kwoty. Układ plików tego banku może nie być obsługiwany.");
    if (wyciag.rows.length === 0) return setBlad("W pliku nie ma żadnych transakcji.");
    if (wyciag.rows.length > MAX_WIERSZY) return setBlad("Plik ma więcej niż 2 000 wierszy. Pobierz wyciąg za krótszy okres.");
    setPlik({ nazwa: f.name, wyciag });
    setKolumny(wyciag.guess);
    setKrok(1);
  }

  async function porownaj() {
    setBlad("");
    setSprawdza(true);
    const daty = rows.map((r) => r.date).sort();
    const w = await loadKnown(daty[0], daty[daty.length - 1]).catch(() => ({ ok: false as const, message: BLAD_ZAPISU }));
    setSprawdza(false);
    if (!w.ok) return setBlad(w.message);
    // Wiersz jest najpóźniej z dziś, a szukamy do 3 dni od niego; dzisiejsze odnowienie jest już zapisane
    const nadchodzace = renewalsBetween(data.subs.subs, addDays(dzis, 1), addDays(dzis, 3)).map((o) => ({ date: o.date, amount: o.sub.price ?? 0 }));
    const wynik = matchRows(rows, w.known, kontoId, nadchodzace);
    const inne = data.categories.find((c) => c.system === "other")?.id;
    setPorownanie(wynik);
    setImportId(crypto.randomUUID());
    setWybory(
      wynik.map(({ state, categoryId }, i) => ({
        on: state === "new",
        cel: rows[i].amount > 0 ? "" : `kat:${data.categories.some((c) => c.id === categoryId) ? categoryId : inne}`,
      })),
    );
    setWszystkie(false);
    setKrok(2);
  }

  const zaznaczone = krok === 2 ? rows.flatMap((r, i) => (wybory[i].on ? [{ ...r, cel: wybory[i].cel }] : [])) : [];
  const suma = zaznaczone.reduce((a, r) => a + r.amount, 0);
  // Wiersze do dnia startu konta są już w jego saldzie
  const start = konto?.startDate ?? null;
  const saldo =
    !konto || start === null || konto.balanceToday === null
      ? null
      : konto.balanceToday + zaznaczone.filter((r) => r.date > start).reduce((a, r) => a + r.amount, 0);

  async function zapisz() {
    if (zaznaczone.length === 0) return;
    setBlad("");
    const w = await wyslij(() =>
      importStatement(
        kontoId,
        zaznaczone.map(({ cel, ...r }) => ({
          ...r,
          categoryId: cel.startsWith("kat:") ? cel.slice(4) : null,
          transferAccountId: cel.startsWith("konto:") ? cel.slice(6) : null,
        })),
        importId,
      ),
    );
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    undoToast(
      `Zaimportowano ${plPlural(("count" in w ? w.count : undefined) ?? zaznaczone.length, "transakcję", "transakcje", "transakcji")}`,
      () => undoImport(importId),
      { label: "Popraw saldo", onClick: () => onFixBalance(kontoId) },
    );
    onClose();
    const miesiac = zaznaczone.reduce((a, r) => (r.date > a ? r.date : a), "").slice(0, 7);
    if (miesiac !== data.month) router.push(miesiac === data.today.slice(0, 7) ? "/pieniadze" : `/pieniadze?miesiac=${miesiac}`, { scroll: false });
  }

  // Puste kolumny na końcu wiersza (mBank kończy każdy średnikiem) nie są do wyboru
  const nazwyKolumn = (plik?.wyciag.header ?? []).flatMap((n, i) => {
    const nazwa = n.trim().replace(/^#/, "");
    return nazwa !== "" || plik?.wyciag.rows.some((w) => (w[i] ?? "").trim() !== "") ? [[i, nazwa || `Kolumna ${i + 1}`] as const] : [];
  });

  return (
    <SportDialog
      wide
      title="Importuj wyciąg"
      description={
        [
          "Plik CSV z historią konta, pobrany z banku.",
          "Sprawdź konto i kolumny rozpoznane w pliku.",
          `Zaznaczone wiersze zapiszą się jako transakcje konta „${konto?.name}”.`,
        ][krok]
      }
      pending={pending || sprawdza}
      onClose={onClose}
      cancelLabel={krok === 0 ? "Anuluj" : "Wstecz"}
      onCancel={
        krok === 0
          ? onClose
          : () => {
              setBlad("");
              setKrok(krok - 1);
            }
      }
      info={
        krok > 0 &&
        blad && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[340px]")}>
            {blad}
          </p>
        )
      }
      actions={
        krok > 0 && (
          <Button
            className="px-4"
            disabled={pending || sprawdza || (krok === 1 ? rows.length === 0 : zaznaczone.length === 0)}
            onClick={() => void (krok === 1 ? porownaj() : zapisz())}
          >
            {krok === 2 ? `Importuj ${plPlural(zaznaczone.length, "transakcję", "transakcje", "transakcji")}` : sprawdza ? "Sprawdzam…" : "Dalej"}
          </Button>
        )
      }
    >
      <ol aria-label="Kroki" className="m-0 mb-1 flex flex-none list-none items-center gap-4 p-0">
        {KROKI.map((t, i) => (
          <li
            key={t}
            aria-current={i === krok ? "step" : undefined}
            className={cn("flex items-center gap-1.5 text-[13px] leading-5", i === krok ? "font-medium text-[#18181b]" : "text-muted-foreground")}
          >
            <span
              className={cn(
                "grid size-5 place-items-center rounded-[5px] font-mono text-[11px] font-medium",
                i < krok ? "bg-[#ecf5ee] text-[#2f5239]" : i === krok ? "bg-[#18181b] text-white" : "bg-[#f4f4f5] text-muted-foreground",
              )}
            >
              {i + 1}
            </span>
            {t}
          </li>
        ))}
      </ol>

      {krok === 0 && (
        <>
          <input
            ref={plikRef}
            type="file"
            accept=".csv,text/csv"
            aria-label="Plik wyciągu"
            className="hidden"
            onChange={(e) => {
              void wczytaj(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => plikRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void wczytaj(e.dataTransfer.files[0]);
            }}
            aria-describedby={blad ? "wyciag-blad" : undefined}
            className="flex flex-none cursor-pointer flex-col items-center gap-1.5 rounded-[8px] border border-dashed border-black/[.18] bg-[#fafafa] px-4 py-10 hover:border-[#3f7350] hover:bg-[#f6faf7] focus-visible:shadow-focus focus-visible:outline-none"
          >
            <Upload aria-hidden="true" className="mb-1 size-5 text-[#3f7350]" />
            <b className="font-medium">Przeciągnij plik CSV albo kliknij, żeby wybrać</b>
            <span className="text-[13px] leading-[18px] text-muted-foreground">Do 1 MB i 2 000 wierszy. Nic się nie zapisze przed podglądem.</span>
          </button>
          {blad && (
            <p id="wyciag-blad" role="alert" className={FERR}>
              {blad}
            </p>
          )}
        </>
      )}

      {krok === 1 && plik && (
        <>
          <p className="m-0 flex flex-none items-baseline justify-between gap-3 rounded-[8px] border border-[#f0f0f2] bg-[#fafafa] px-3 py-2.5 text-[13px] leading-5">
            <b className="min-w-0 truncate font-medium">{plik.nazwa}</b>
            <span className="flex-none font-mono text-xs text-[#52525b] tabular-nums">{plPlural(plik.wyciag.rows.length, "wiersz", "wiersze", "wierszy")}</span>
          </p>

          <div className={cn(FLD, "flex-none")}>
            <span className={ETYKIETA}>Konto</span>
            <ToggleGroup type="single" aria-label="Konto" value={kontoId} onValueChange={(v) => v && setKontoId(v)} spacing={1.5} className="w-full flex-wrap">
              {konta.map((a) => (
                <ToggleGroupItem key={a.id} value={a.id} className={cn(CHIP, "max-w-full text-sm font-normal")}>
                  <span className="truncate">{a.name}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="grid flex-none grid-cols-3 gap-3">
            {(
              [
                ["date", "Data"],
                ["description", "Opis"],
                ["amount", "Kwota"],
              ] as const
            ).map(([k, t]) => (
              <label key={k} className={FLD}>
                <span className={ETYKIETA}>{t}</span>
                <span className="relative block">
                  <select
                    value={kolumny[k]}
                    onChange={(e) => setKolumny({ ...kolumny, [k]: Number(e.target.value) })}
                    className={cn(LISTA, "h-9 text-sm")}
                  >
                    {kolumny[k] < 0 && <option value={-1}>Wybierz kolumnę</option>}
                    {nazwyKolumn.map(([i, nazwa]) => (
                      <option key={i} value={i}>
                        {nazwa}
                      </option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden="true" className={STRZALKA} />
                </span>
              </label>
            ))}
          </div>

          <div className={cn(FLD, "flex-none")}>
            <span className={ETYKIETA}>Tak to odczytujemy</span>
            {rows.length === 0 ? (
              <p role="alert" className={FERR}>
                {`Żaden wiersz nie pasuje (${[...new Set(skipped.map((s) => s.reason))].slice(0, 3).join(", ")}). Wybierz inne kolumny albo plik.`}
              </p>
            ) : (
              <>
                <div className={TABELA}>
                  <table className="w-full table-fixed border-collapse text-sm">
                    <tbody>
                      {rows.slice(0, 3).map((r, i) => (
                        <tr key={i} className="group/t">
                          <td className={cn(TD, "w-[104px] font-mono text-[12.5px] text-[#52525b]")}>{`${dzienMies(r.date)}.${r.date.slice(0, 4)}`}</td>
                          <td className={cn(TD, "truncate")}>{r.description}</td>
                          <td className={cn(TD, "w-[130px] text-right font-mono text-[12.5px] font-bold", r.amount > 0 && "text-[#2f5239]")}>
                            {`${r.amount > 0 ? "+" : ""}${zl(r.amount)}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {skipped.length > 0 && (
                  <span className="text-xs leading-4 text-[#52525b]">
                    {`${plPlural(skipped.length, "wiersz odpadnie", "wiersze odpadną", "wierszy odpadnie")}. Powody zobaczysz w podglądzie.`}
                  </span>
                )}
              </>
            )}
          </div>
        </>
      )}

      {krok === 2 && (
        <>
          <div className={cn(TABELA, "max-h-[min(400px,44vh)] overflow-y-auto")}>
            <table className="w-full table-fixed border-collapse text-sm">
              <thead>
                <tr>
                  <th className={cn(TH, "w-10")}>
                    <span className="sr-only">Importuj</span>
                  </th>
                  <th className={cn(TH, rows.some((r) => r.date.slice(0, 4) !== dzis.slice(0, 4)) ? "w-[96px]" : "w-[60px]")}>Data</th>
                  <th className={TH}>Opis</th>
                  <th className={cn(TH, "w-[212px]")}>Kategoria</th>
                  <th className={cn(TH, "w-[116px] text-right")}>Kwota</th>
                </tr>
              </thead>
              <tbody>
                {(wszystkie ? rows : rows.slice(0, ILE)).map((r, i) => (
                  <Wiersz key={i} nr={i} row={r} porownanie={porownanie[i]} wybor={wybory[i]} kontoId={kontoId} data={data} onChange={setWybory} />
                ))}
              </tbody>
            </table>
            {rows.length > ILE && !wszystkie && (
              <div className="border-t border-black/[.07] p-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full border-black/10 bg-white text-[13.5px] font-normal hover:bg-[#f6f6f6]"
                  onClick={() => setWszystkie(true)}
                >
                  {`Pokaż wszystkie (${rows.length})`}
                </Button>
              </div>
            )}
          </div>

          {skipped.length > 0 && (
            <section aria-labelledby="pominiete-t" className={cn(FLD, "flex-none")}>
              <span id="pominiete-t" className={ETYKIETA}>{`Pominięte · ${skipped.length}`}</span>
              <ul className="m-0 flex max-h-[120px] list-none flex-col overflow-y-auto rounded-[8px] border border-[#f0f0f2] bg-[#fafafa] px-3.5 py-1.5 text-[13px] leading-6 text-[#52525b]">
                {skipped.map((s, i) => (
                  <li key={i} className="flex items-baseline gap-3">
                    <span className="w-[84px] flex-none truncate font-mono text-[12px]">{s.date || "—"}</span>
                    <span className="min-w-0 flex-1 truncate">{s.description || "—"}</span>
                    <span className="max-w-[130px] flex-none truncate font-mono text-[12px]">{s.amount}</span>
                    <span className="w-[150px] flex-none truncate text-right text-[#7a5a06]">{s.reason}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div
            role="group"
            aria-label="Po imporcie"
            className="grid flex-none grid-cols-3 gap-px overflow-hidden rounded-[8px] border border-[#f0f0f2] bg-[#f0f0f2]"
          >
            {(
              [
                ["Zaznaczone", `${zaznaczone.length} z ${rows.length}`],
                ["Suma zaznaczonych", suma],
                ["Saldo po imporcie", saldo],
              ] as const
            ).map(([t, v]) => (
              <div key={t} className="flex min-w-0 flex-col gap-0.5 bg-[#fafafa] px-3 py-2.5">
                <span className="truncate text-xs leading-4 text-[#52525b]">{t}</span>
                <b className="font-mono text-[15px] leading-5 font-medium tabular-nums">
                  {v === null ? "—" : typeof v === "string" ? v : <NumberTicker value={v} format={zl} />}
                </b>
              </div>
            ))}
          </div>
        </>
      )}
    </SportDialog>
  );
}

// memo: kliknięcie w jeden z 2000 wierszy przerysowuje tylko jego
const Wiersz = memo(function Wiersz({
  nr,
  row,
  porownanie: { state, otherAccountId, similarTo, renewalDate },
  wybor,
  kontoId,
  data,
  onChange,
}: {
  nr: number;
  row: ImportRow;
  porownanie: Porownanie;
  wybor: Wybor;
  kontoId: string;
  data: MoneyData;
  onChange: Dispatch<SetStateAction<Wybor[]>>;
}) {
  const zmien = (o: Partial<Wybor>) => onChange((w) => w.map((x, i) => (i === nr ? { ...x, ...o } : x)));
  const drugie = data.accounts.find((a) => a.id === otherAccountId)?.name;
  const powod = {
    new: null,
    duplicate: "już zapisana wcześniej",
    renewal: `już jest jako odnowienie${drugie ? ` z konta „${drugie}”` : ""}`,
    transfer: `już jest jako przelew${drugie ? ` ${row.amount < 0 ? "na" : "z"} „${drugie}”` : ""}`,
    similar: similarTo ? `podobna do wpisu »${similarTo}«` : "podobna do wpisu bez opisu",
    upcoming: `zapisze się jako odnowienie ${renewalDate ? dzienMies(renewalDate) : ""}`,
  }[state];
  const dzien = `${dzienMies(row.date)}${row.date.slice(0, 4) === data.today.slice(0, 4) ? "" : `.${row.date.slice(0, 4)}`}`;
  const opis = `${row.description}, ${dzien}`;
  return (
    <tr className={cn("group/t hover:bg-[#fcfcfb]", !wybor.on && "text-muted-foreground")}>
      <td className={TD}>
        <Checkbox
          checked={wybor.on}
          onCheckedChange={(v) => zmien({ on: v === true })}
          aria-label={`Importuj: ${opis}`}
          aria-describedby={powod ? `powod-${nr}` : undefined}
          className="block data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
        />
      </td>
      <td className={cn(TD, "font-mono text-[12.5px] text-[#52525b]")}>{dzien}</td>
      <td className={TD}>
        <span className="block truncate font-medium" title={row.description}>
          {row.description}
        </span>
        {powod && (
          <span id={`powod-${nr}`} className="block text-xs [overflow-wrap:anywhere] leading-4 text-[#7a5a06]">
            {powod}
          </span>
        )}
      </td>
      <td className={TD}>
        <span className="relative block">
          <select
            aria-label={`Kategoria: ${opis}`}
            value={wybor.cel}
            disabled={!wybor.on}
            onChange={(e) => zmien({ cel: e.target.value })}
            className={cn(LISTA, "h-8 pr-6 pl-2 text-[13px]")}
          >
            {row.amount > 0 ? (
              <option value="">Przychód</option>
            ) : (
              data.categories.map((c) => (
                <option key={c.id} value={`kat:${c.id}`}>
                  {c.name}
                </option>
              ))
            )}
            <optgroup label={row.amount < 0 ? "Przelew na konto" : "Przelew z konta"}>
              {data.accounts
                .filter((a) => !a.archived && a.id !== kontoId)
                .map((a) => (
                  <option key={a.id} value={`konto:${a.id}`}>
                    {`Przelew ${row.amount < 0 ? "→" : "←"} ${a.name}`}
                  </option>
                ))}
            </optgroup>
          </select>
          <ChevronDown aria-hidden="true" className={STRZALKA} />
        </span>
      </td>
      <td className={cn(TD, "text-right font-mono text-[12.5px] font-bold whitespace-nowrap", wybor.on && row.amount > 0 && "text-[#2f5239]")}>
        {`${row.amount > 0 ? "+" : ""}${formatZl(row.amount, data.currency)}`}
      </td>
    </tr>
  );
});
