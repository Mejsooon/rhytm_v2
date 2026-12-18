"use client";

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
import { dayMonth, formatMoney, type MoneyData } from "./model";
import { decodeStatement, matchRows, MAX_ROWS, readStatement, toImportRows, type Columns, type ImportRow, type Statement } from "./statement";
import { renewalsBetween } from "./subscriptions";

type Match = ReturnType<typeof matchRows>[number];
// target: "cat:<id>" = expense, "account:<id>" = transfer, empty = income
type Choice = { on: boolean; target: string };

const STEPS = ["Plik", "Konto i kolumny", "Podgląd"];
const VISIBLE_ROWS = 200;
const LABEL = cn(LBL, "leading-5");
const TABLE = "flex-none overflow-hidden rounded-[8px] border border-black/[.07] bg-white";
const TH =
  "sticky top-0 z-[1] h-9 bg-[#fafafa] px-2 text-left font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase shadow-[inset_0_-1px_0_rgba(0,0,0,.07)] first:pl-3.5 last:pr-3.5";
const TD = "h-11 border-t border-black/[.07] px-2 py-1 align-middle group-first/t:border-t-0 first:pl-3.5 last:pr-3.5";
const LIST =
  "w-full cursor-pointer appearance-none truncate rounded-[6px] border border-black/10 bg-white pr-7 pl-2.5 text-[#18181b] outline-none hover:border-[#c4c4cc] focus-visible:border-[#3f7350] focus-visible:shadow-[0_0_0_3px_rgba(63,115,80,.15)] disabled:cursor-default disabled:opacity-50";
const ARROW = "pointer-events-none absolute top-1/2 right-1.5 size-3.5 -translate-y-1/2 text-muted-foreground";

export function ImportDialog({
  data,
  onClose,
  onFixBalance,
}: {
  data: MoneyData;
  onClose: () => void;
  onFixBalance: (accountId: string) => void;
}) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const { pending, save: send } = useSave();
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<{ name: string; statement: Statement } | null>(null);
  const [columns, setColumns] = useState<Columns>({ date: -1, description: -1, amount: -1 });
  const [accountId, setAccountId] = useState(data.defaultAccountId);
  const [matches, setMatches] = useState<Match[]>([]);
  const [choices, setChoices] = useState<Choice[]>([]);
  // One per preview, also when saving again after an error
  const [importId, setImportId] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  // The day the dialog opened: midnight must not shift the rows under the checkboxes
  const [today] = useState(data.today);

  const money = (cents: number) => formatMoney(cents, data.currency);
  const accounts = data.accounts.filter((a) => !a.archived);
  const account = data.accounts.find((a) => a.id === accountId);
  const { rows, skipped } = useMemo(
    () => (file ? toImportRows(file.statement, columns, today, data.currency) : { rows: [], skipped: [] }),
    [file, columns, today, data.currency],
  );

  async function loadFile(f: File | undefined) {
    if (!f) return;
    setError("");
    if (f.size > CSV_MAX_BYTES) return setError("Plik jest większy niż 1 MB.");
    const bytes = await f.arrayBuffer().catch(() => null);
    if (!bytes) return setError("Nie udało się odczytać pliku.");
    const statement = readStatement(decodeStatement(bytes));
    if (!statement) return setError("Potrzebny jest wiersz nagłówka z datą i jedną kolumną kwoty. Układ plików tego banku może nie być obsługiwany.");
    if (statement.rows.length === 0) return setError("W pliku nie ma żadnych transakcji.");
    if (statement.rows.length > MAX_ROWS) return setError("Plik ma więcej niż 2 000 wierszy. Pobierz wyciąg za krótszy okres.");
    setFile({ name: f.name, statement });
    setColumns(statement.guess);
    setStep(1);
  }

  async function compare() {
    setError("");
    setChecking(true);
    const dates = rows.map((r) => r.date).sort();
    const response = await loadKnown(dates[0], dates[dates.length - 1]).catch(() => ({ ok: false as const, message: BLAD_ZAPISU }));
    setChecking(false);
    if (!response.ok) return setError(response.message);
    // A row is from today at the latest, and the search goes 3 days from it; today's renewal is already saved
    const upcoming = renewalsBetween(data.subs.subs, addDays(today, 1), addDays(today, 3)).map((o) => ({ date: o.date, amount: o.sub.price ?? 0 }));
    const result = matchRows(rows, response.known, accountId, upcoming);
    const otherId = data.categories.find((c) => c.system === "other")?.id;
    setMatches(result);
    setImportId(crypto.randomUUID());
    setChoices(
      result.map(({ state, categoryId }, i) => ({
        on: state === "new",
        target: rows[i].amount > 0 ? "" : `cat:${data.categories.some((c) => c.id === categoryId) ? categoryId : otherId}`,
      })),
    );
    setShowAll(false);
    setStep(2);
  }

  const checked = step === 2 ? rows.flatMap((r, i) => (choices[i].on ? [{ ...r, target: choices[i].target }] : [])) : [];
  const sum = checked.reduce((a, r) => a + r.amount, 0);
  // Rows up to the account's start day are already in its balance
  const start = account?.startDate ?? null;
  const balance =
    !account || start === null || account.balanceToday === null
      ? null
      : account.balanceToday + checked.filter((r) => r.date > start).reduce((a, r) => a + r.amount, 0);

  async function save() {
    if (checked.length === 0) return;
    setError("");
    const response = await send(() =>
      importStatement(
        accountId,
        checked.map(({ target, ...r }) => ({
          ...r,
          categoryId: target.startsWith("cat:") ? target.slice(4) : null,
          transferAccountId: target.startsWith("account:") ? target.slice(8) : null,
        })),
        importId,
      ),
    );
    if (!response) return;
    if (!response.ok) return setError(response.message);
    undoToast(
      `Zaimportowano ${plPlural(("count" in response ? response.count : undefined) ?? checked.length, "transakcję", "transakcje", "transakcji")}`,
      () => undoImport(importId),
      { label: "Popraw saldo", onClick: () => onFixBalance(accountId) },
    );
    onClose();
    const month = checked.reduce((a, r) => (r.date > a ? r.date : a), "").slice(0, 7);
    if (month !== data.month) router.push(month === data.today.slice(0, 7) ? "/pieniadze" : `/pieniadze?miesiac=${month}`, { scroll: false });
  }

  // Empty columns at the end of a row (mBank ends each with a semicolon) cannot be chosen
  const columnNames = (file?.statement.header ?? []).flatMap((n, i) => {
    const name = n.trim().replace(/^#/, "");
    return name !== "" || file?.statement.rows.some((r) => (r[i] ?? "").trim() !== "") ? [[i, name || `Kolumna ${i + 1}`] as const] : [];
  });

  return (
    <SportDialog
      wide
      title="Importuj wyciąg"
      description={
        [
          "Plik CSV z historią konta, pobrany z banku.",
          "Sprawdź konto i kolumny rozpoznane w pliku.",
          `Zaznaczone wiersze zapiszą się jako transakcje konta „${account?.name}”.`,
        ][step]
      }
      pending={pending || checking}
      onClose={onClose}
      cancelLabel={step === 0 ? "Anuluj" : "Wstecz"}
      onCancel={
        step === 0
          ? onClose
          : () => {
              setError("");
              setStep(step - 1);
            }
      }
      info={
        step > 0 &&
        error && (
          <p role="alert" className={cn(FERR, "mr-auto max-w-[340px]")}>
            {error}
          </p>
        )
      }
      actions={
        step > 0 && (
          <Button
            className="px-4"
            disabled={pending || checking || (step === 1 ? rows.length === 0 : checked.length === 0)}
            onClick={() => void (step === 1 ? compare() : save())}
          >
            {step === 2 ? `Importuj ${plPlural(checked.length, "transakcję", "transakcje", "transakcji")}` : checking ? "Sprawdzam…" : "Dalej"}
          </Button>
        )
      }
    >
      <ol aria-label="Kroki" className="m-0 mb-1 flex flex-none list-none items-center gap-4 p-0">
        {STEPS.map((t, i) => (
          <li
            key={t}
            aria-current={i === step ? "step" : undefined}
            className={cn("flex items-center gap-1.5 text-[13px] leading-5", i === step ? "font-medium text-[#18181b]" : "text-muted-foreground")}
          >
            <span
              className={cn(
                "grid size-5 place-items-center rounded-[5px] font-mono text-[11px] font-medium",
                i < step ? "bg-[#ecf5ee] text-[#2f5239]" : i === step ? "bg-[#18181b] text-white" : "bg-[#f4f4f5] text-muted-foreground",
              )}
            >
              {i + 1}
            </span>
            {t}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            aria-label="Plik wyciągu"
            className="hidden"
            onChange={(e) => {
              void loadFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void loadFile(e.dataTransfer.files[0]);
            }}
            aria-describedby={error ? "statement-error" : undefined}
            className="flex flex-none cursor-pointer flex-col items-center gap-1.5 rounded-[8px] border border-dashed border-black/[.18] bg-[#fafafa] px-4 py-10 hover:border-[#3f7350] hover:bg-[#f6faf7] focus-visible:shadow-focus focus-visible:outline-none"
          >
            <Upload aria-hidden="true" className="mb-1 size-5 text-[#3f7350]" />
            <b className="font-medium">Przeciągnij plik CSV albo kliknij, żeby wybrać</b>
            <span className="text-[13px] leading-[18px] text-muted-foreground">Do 1 MB i 2 000 wierszy. Nic się nie zapisze przed podglądem.</span>
          </button>
          {error && (
            <p id="statement-error" role="alert" className={FERR}>
              {error}
            </p>
          )}
        </>
      )}

      {step === 1 && file && (
        <>
          <p className="m-0 flex flex-none items-baseline justify-between gap-3 rounded-[8px] border border-[#f0f0f2] bg-[#fafafa] px-3 py-2.5 text-[13px] leading-5">
            <b className="min-w-0 truncate font-medium">{file.name}</b>
            <span className="flex-none font-mono text-xs text-[#52525b] tabular-nums">{plPlural(file.statement.rows.length, "wiersz", "wiersze", "wierszy")}</span>
          </p>

          <div className={cn(FLD, "flex-none")}>
            <span className={LABEL}>Konto</span>
            <ToggleGroup type="single" aria-label="Konto" value={accountId} onValueChange={(v) => v && setAccountId(v)} spacing={1.5} className="w-full flex-wrap">
              {accounts.map((a) => (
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
                <span className={LABEL}>{t}</span>
                <span className="relative block">
                  <select
                    value={columns[k]}
                    onChange={(e) => setColumns({ ...columns, [k]: Number(e.target.value) })}
                    className={cn(LIST, "h-9 text-sm")}
                  >
                    {columns[k] < 0 && <option value={-1}>Wybierz kolumnę</option>}
                    {columnNames.map(([i, name]) => (
                      <option key={i} value={i}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden="true" className={ARROW} />
                </span>
              </label>
            ))}
          </div>

          <div className={cn(FLD, "flex-none")}>
            <span className={LABEL}>Tak to odczytujemy</span>
            {rows.length === 0 ? (
              <p role="alert" className={FERR}>
                {`Żaden wiersz nie pasuje (${[...new Set(skipped.map((s) => s.reason))].slice(0, 3).join(", ")}). Wybierz inne kolumny albo plik.`}
              </p>
            ) : (
              <>
                <div className={TABLE}>
                  <table className="w-full table-fixed border-collapse text-sm">
                    <tbody>
                      {rows.slice(0, 3).map((r, i) => (
                        <tr key={i} className="group/t">
                          <td className={cn(TD, "w-[104px] font-mono text-[12.5px] text-[#52525b]")}>{`${dayMonth(r.date)}.${r.date.slice(0, 4)}`}</td>
                          <td className={cn(TD, "truncate")}>{r.description}</td>
                          <td className={cn(TD, "w-[130px] text-right font-mono text-[12.5px] font-bold", r.amount > 0 && "text-[#2f5239]")}>
                            {`${r.amount > 0 ? "+" : ""}${money(r.amount)}`}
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

      {step === 2 && (
        <>
          <div className={cn(TABLE, "max-h-[min(400px,44vh)] overflow-y-auto")}>
            <table className="w-full table-fixed border-collapse text-sm">
              <thead>
                <tr>
                  <th className={cn(TH, "w-10")}>
                    <span className="sr-only">Importuj</span>
                  </th>
                  <th className={cn(TH, rows.some((r) => r.date.slice(0, 4) !== today.slice(0, 4)) ? "w-[96px]" : "w-[60px]")}>Data</th>
                  <th className={TH}>Opis</th>
                  <th className={cn(TH, "w-[212px]")}>Kategoria</th>
                  <th className={cn(TH, "w-[116px] text-right")}>Kwota</th>
                </tr>
              </thead>
              <tbody>
                {(showAll ? rows : rows.slice(0, VISIBLE_ROWS)).map((r, i) => (
                  <Row key={i} index={i} row={r} match={matches[i]} choice={choices[i]} accountId={accountId} data={data} onChange={setChoices} />
                ))}
              </tbody>
            </table>
            {rows.length > VISIBLE_ROWS && !showAll && (
              <div className="border-t border-black/[.07] p-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full border-black/10 bg-white text-[13.5px] font-normal hover:bg-[#f6f6f6]"
                  onClick={() => setShowAll(true)}
                >
                  {`Pokaż wszystkie (${rows.length})`}
                </Button>
              </div>
            )}
          </div>

          {skipped.length > 0 && (
            <section aria-labelledby="skipped-t" className={cn(FLD, "flex-none")}>
              <span id="skipped-t" className={LABEL}>{`Pominięte · ${skipped.length}`}</span>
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
                ["Zaznaczone", `${checked.length} z ${rows.length}`],
                ["Suma zaznaczonych", sum],
                ["Saldo po imporcie", balance],
              ] as const
            ).map(([t, v]) => (
              <div key={t} className="flex min-w-0 flex-col gap-0.5 bg-[#fafafa] px-3 py-2.5">
                <span className="truncate text-xs leading-4 text-[#52525b]">{t}</span>
                <b className="font-mono text-[15px] leading-5 font-medium tabular-nums">
                  {v === null ? "—" : typeof v === "string" ? v : <NumberTicker value={v} format={money} />}
                </b>
              </div>
            ))}
          </div>
        </>
      )}
    </SportDialog>
  );
}

// memo: a click in one of 2000 rows redraws only that one
const Row = memo(function Row({
  index,
  row,
  match: { state, otherAccountId, similarTo, renewalDate },
  choice,
  accountId,
  data,
  onChange,
}: {
  index: number;
  row: ImportRow;
  match: Match;
  choice: Choice;
  accountId: string;
  data: MoneyData;
  onChange: Dispatch<SetStateAction<Choice[]>>;
}) {
  const change = (o: Partial<Choice>) => onChange((choices) => choices.map((x, i) => (i === index ? { ...x, ...o } : x)));
  const otherName = data.accounts.find((a) => a.id === otherAccountId)?.name;
  const reason = {
    new: null,
    duplicate: "już zapisana wcześniej",
    renewal: `już jest jako odnowienie${otherName ? ` z konta „${otherName}”` : ""}`,
    transfer: `już jest jako przelew${otherName ? ` ${row.amount < 0 ? "na" : "z"} „${otherName}”` : ""}`,
    similar: similarTo ? `podobna do wpisu »${similarTo}«` : "podobna do wpisu bez opisu",
    upcoming: `zapisze się jako odnowienie ${renewalDate ? dayMonth(renewalDate) : ""}`,
  }[state];
  const day = `${dayMonth(row.date)}${row.date.slice(0, 4) === data.today.slice(0, 4) ? "" : `.${row.date.slice(0, 4)}`}`;
  const label = `${row.description}, ${day}`;
  return (
    <tr className={cn("group/t hover:bg-[#fcfcfb]", !choice.on && "text-muted-foreground")}>
      <td className={TD}>
        <Checkbox
          checked={choice.on}
          onCheckedChange={(v) => change({ on: v === true })}
          aria-label={`Importuj: ${label}`}
          aria-describedby={reason ? `reason-${index}` : undefined}
          className="block data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350]"
        />
      </td>
      <td className={cn(TD, "font-mono text-[12.5px] text-[#52525b]")}>{day}</td>
      <td className={TD}>
        <span className="block truncate font-medium" title={row.description}>
          {row.description}
        </span>
        {reason && (
          <span id={`reason-${index}`} className="block text-xs [overflow-wrap:anywhere] leading-4 text-[#7a5a06]">
            {reason}
          </span>
        )}
      </td>
      <td className={TD}>
        <span className="relative block">
          <select
            aria-label={`Kategoria: ${label}`}
            value={choice.target}
            disabled={!choice.on}
            onChange={(e) => change({ target: e.target.value })}
            className={cn(LIST, "h-8 pr-6 pl-2 text-[13px]")}
          >
            {row.amount > 0 ? (
              <option value="">Przychód</option>
            ) : (
              data.categories.map((c) => (
                <option key={c.id} value={`cat:${c.id}`}>
                  {c.name}
                </option>
              ))
            )}
            <optgroup label={row.amount < 0 ? "Przelew na konto" : "Przelew z konta"}>
              {data.accounts
                .filter((a) => !a.archived && a.id !== accountId)
                .map((a) => (
                  <option key={a.id} value={`account:${a.id}`}>
                    {`Przelew ${row.amount < 0 ? "→" : "←"} ${a.name}`}
                  </option>
                ))}
            </optgroup>
          </select>
          <ChevronDown aria-hidden="true" className={ARROW} />
        </span>
      </td>
      <td className={cn(TD, "text-right font-mono text-[12.5px] font-bold whitespace-nowrap", choice.on && row.amount > 0 && "text-[#2f5239]")}>
        {`${row.amount > 0 ? "+" : ""}${formatMoney(row.amount, data.currency)}`}
      </td>
    </tr>
  );
});
