"use client";

import * as React from "react";
import { Funnel, ListFilter, Plus, X } from "lucide-react";

import {
  ActionPopover,
  Button,
  Card,
  Checkbox,
  Chip,
  DatePicker,
  Dropdown,
  FIELD,
  FormDialog,
  MENU_ITEM,
  MENU_LABEL,
  MENU_SEPARATOR,
  Segment,
  StatusBadge,
  TextField,
  type IsoDate,
} from "@/components/controls";
import type { PageField } from "../fields";
import { cn } from "@/lib/utils";
import { operatorsFor, type FilterCond, type PageRow, type SortKey } from "../table-model";
import { OptionBadge } from "./option-badge";
import { PLAKIETKA } from "./table-toolbar";

// Nazwy operatorów w liście „Operator” (makieta: „jest”, „jest jednym z”, „≥”); dla Checkboxa
// operator to zawsze „jest”, a wartość („zaznaczone” / „niezaznaczone”) wybiera op
const NAZWY_OPERATOROW: Record<FilterCond["op"], string> = {
  checked: "jest",
  unchecked: "jest",
  in: "jest jednym z",
  gte: "≥",
  lte: "≤",
  contains: "zawiera",
  before: "przed",
  after: "po",
  empty: "jest puste",
  not_empty: "nie jest puste",
  within_days: "w ciągu dni",
  last_days: "w ostatnich dniach",
  this_year: "w tym roku",
  not_in: "nie jest żadnym z",
  not_equals: "nie jest równe",
};

// Web: jeden wiersz siatki na warunek (jak w makiecie); telefon: warunek jako karta z polem i ✕ w jednym rzędzie
const SIATKA = "flex flex-col gap-2 min-[800px]:gap-3";
const WARUNEK =
  "grid items-center gap-1.5 min-[800px]:grid-cols-[48px_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.3fr)_32px] max-[799px]:grid-cols-[minmax(0,1fr)_44px] max-[799px]:rounded-lg max-[799px]:border max-[799px]:border-border max-[799px]:p-2";

// Telefon (poniżej 800 px) według mediów; po stronie serwera i w testach (bez matchMedia) false = dymek weba
function subskrybujTelefon(wywolaj: () => void) {
  const mq = window.matchMedia("(max-width: 799px)");
  mq.addEventListener?.("change", wywolaj);
  return () => mq.removeEventListener?.("change", wywolaj);
}
function czyTelefon() {
  return typeof window.matchMedia === "function" && window.matchMedia("(max-width: 799px)").matches;
}

// Filtr tabeli. Web (S2Table): menu z opcjami pól Wybór i Status do odhaczenia (warunek „in”), „Wyczyść”
// i „Zapisz jako widok”. Inne warunki (z gotowych widoków albo telefonu) działają dalej i liczą się w plakietce.
// Każda zmiana działa od razu — wywołujący zapisuje ją w bieżącym widoku.
// Telefon (CMFilterSheet): przycisk „Filtr i sortowanie” 44 px i arkusz „Wyczyść · Filtr i widok · Gotowe”
// z kreatorem warunków, sortowaniem (pole + „Rosnąco / Malejąco”) i „Zapisz jako widok”.
export function FilterPopover({
  fields,
  filters: filtryZapisane,
  today,
  rows,
  shown,
  total,
  open,
  onOpenChange,
  onChange,
  onSaveAsView,
  triggerClassName,
  sort,
  onSortChange,
  group,
}: {
  fields: PageField[];
  filters: FilterCond[];
  today: IsoDate;
  // Wszystkie wiersze (bez usuniętych): liczby przy opcjach w menu weba
  rows: PageRow[];
  // Wiersze po filtrze i wszystkie (bez usuniętych)
  shown: number;
  total: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (filters: FilterCond[]) => void;
  // „Zapisz jako widok”: nowy zapisany widok z bieżącymi warunkami (bez tej funkcji przycisku nie ma)
  onSaveAsView?: () => void;
  triggerClassName: string;
  // Telefon: klucze sortowania tabeli i ich zmiana (zapis od razu, jak w menu „⋯” tabeli); bez nich arkusz nie ma sekcji sortowania
  sort?: SortKey[];
  onSortChange?: (sort: SortKey[]) => void;
  // Telefon (CMFilterSheet): „Grupuj według” w tym samym arkuszu
  group?: { value: string | null; options: { id: string; label: string; how: string }[]; onChange: (id: string | null) => void };
}) {
  const telefon = React.useSyncExternalStore(
    (wywolaj) => (typeof window.matchMedia === "function" ? subskrybujTelefon(wywolaj) : () => {}),
    czyTelefon,
    () => false,
  );
  // Teksty liczb w trakcie wpisywania (np. „20,”) — wartość warunku trzyma już liczbę
  const [szkice, setSzkice] = React.useState<Record<number, string>>({});
  // Wpisywana wartość (tekst, liczba) idzie do zapisu dopiero po 400 ms bez pisania; do tego czasu dymek
  // pokazuje szkic warunków. Wybór pola, operatora, opcji czy daty zapisuje się od razu (i wysyła szkic).
  const [szkicFiltrow, setSzkicFiltrow] = React.useState<FilterCond[] | null>(null);
  const filters = szkicFiltrow ?? filtryZapisane;
  const czasomierz = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const oczekujace = React.useRef<FilterCond[] | null>(null);
  const onChangeRef = React.useRef(onChange);
  React.useEffect(() => {
    onChangeRef.current = onChange;
  });
  // Zamknięcie tabeli w trakcie pisania: szkic i tak się zapisuje
  React.useEffect(
    () => () => {
      if (czasomierz.current) clearTimeout(czasomierz.current);
      if (oczekujace.current) onChangeRef.current(oczekujace.current);
    },
    [],
  );

  // Zapis od razu (anuluje czekający zapis szkicu, bo `next` już go zawiera)
  function wyslij(next: FilterCond[]) {
    if (czasomierz.current) clearTimeout(czasomierz.current);
    czasomierz.current = null;
    oczekujace.current = null;
    setSzkicFiltrow(null);
    onChange(next);
  }

  // Zapis po 400 ms bez pisania
  function wpisz(i: number, patch: Partial<FilterCond>) {
    const next = filters.map((c, j) => (j === i ? { ...c, ...patch } : c));
    setSzkicFiltrow(next);
    oczekujace.current = next;
    if (czasomierz.current) clearTimeout(czasomierz.current);
    czasomierz.current = setTimeout(() => {
      czasomierz.current = null;
      oczekujace.current = null;
      setSzkicFiltrow(null);
      onChangeRef.current(next);
    }, 400);
  }

  // „Zapisz jako widok”: najpierw czekający szkic, żeby nowy widok miał wpisaną wartość
  function zapiszJakoWidok() {
    if (oczekujace.current) wyslij(oczekujace.current);
    onSaveAsView?.();
  }

  // Zamknięcie dymku albo arkusza wysyła czekający szkic od razu
  function zmienOtwarcie(o: boolean) {
    if (!o && oczekujace.current) wyslij(oczekujace.current);
    onOpenChange(o);
  }

  const warunki = filters.flatMap((c, i) => {
    const pole = fields.find((f) => f.id === c.field_id);
    return pole ? [{ c, i, pole }] : [];
  });

  function zmien(i: number, patch: Partial<FilterCond>) {
    wyslij(filters.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  }

  function dodaj(pole: PageField | undefined) {
    if (!pole) return;
    wyslij([...filters, { field_id: pole.id, op: operatorsFor(pole.type)[0] }]);
  }

  const listaWarunkow = (
    <>
        <div className={SIATKA}>
          {warunki.map(({ c, i, pole }, n) => {
            const operatory = operatorsFor(pole.type);
            const opcje = pole.config.options ?? [];
            const nazwaWartosci = `Wartość warunku ${n + 1}`;
            return (
              <div key={i} className={WARUNEK}>
                <span className="text-xs font-medium text-muted-foreground max-[799px]:col-span-2 min-[800px]:pr-1 min-[800px]:text-right">
                  {n === 0 ? "Gdzie" : "i"}
                </span>
                <div className="min-w-0 max-[799px]:order-1">
                  <Dropdown
                    ariaLabel={`Pole warunku ${n + 1}`}
                    value={pole.id}
                    onChange={(id) => {
                      const nowe = fields.find((f) => f.id === id);
                      if (!nowe || nowe.id === pole.id) return;
                      setSzkice({});
                      zmien(i, { field_id: nowe.id, op: operatorsFor(nowe.type)[0], value: undefined });
                    }}
                    options={fields.map((f) => ({ value: f.id, label: f.name }))}
                  />
                </div>
                <div className="min-w-0 max-[799px]:order-3 max-[799px]:col-span-2">
                  {pole.type === "checkbox" ? (
                    <Dropdown
                      ariaLabel={`Operator warunku ${n + 1}`}
                      value="jest"
                      onChange={() => {}}
                      options={[{ value: "jest", label: "jest" }]}
                    />
                  ) : (
                    <Dropdown
                      ariaLabel={`Operator warunku ${n + 1}`}
                      value={c.op}
                      onChange={(op) => {
                        setSzkice({});
                        // Nowy operator zaczyna od pustej wartości; „w ciągu dni” od 14 dni, „w ostatnich dniach” od 30
                        zmien(i, {
                          op: op as FilterCond["op"],
                          value: op === "within_days" ? 14 : op === "last_days" ? 30 : undefined,
                        });
                      }}
                      options={operatory.map((op) => ({ value: op, label: NAZWY_OPERATOROW[op] }))}
                    />
                  )}
                </div>

                <div className="min-w-0 max-[799px]:order-4 max-[799px]:col-span-2">
                  {pole.type === "checkbox" ? (
                    <Dropdown
                      ariaLabel={nazwaWartosci}
                      value={c.op}
                      onChange={(op) => zmien(i, { op: op as FilterCond["op"] })}
                      options={[
                        { value: "checked", label: "zaznaczone" },
                        { value: "unchecked", label: "niezaznaczone" },
                      ]}
                    />
                  ) : c.op === "empty" || c.op === "not_empty" || c.op === "this_year" ? null : c.op === "in" ||
                    c.op === "not_in" ? (
                    <div
                      role="group"
                      aria-label={nazwaWartosci}
                      className={cn(FIELD, "flex h-auto min-h-8 flex-wrap items-center gap-1 px-1.5 py-1 max-[799px]:h-auto max-[799px]:min-h-11")}
                    >
                      {opcje.map((o) => {
                        const wybrane = Array.isArray(c.value) && c.value.includes(o.id);
                        return (
                          <Chip
                            key={o.id}
                            selected={wybrane}
                            onClick={() => {
                              const obecne = Array.isArray(c.value) ? (c.value as string[]) : [];
                              zmien(i, {
                                value: wybrane ? obecne.filter((id) => id !== o.id) : [...obecne, o.id],
                              });
                            }}
                          >
                            {o.label}
                          </Chip>
                        );
                      })}
                    </div>
                  ) : c.op === "within_days" || c.op === "last_days" ? (
                    // Liczba dni od dziś albo wstecz (co najmniej 1); puste pole zostawia poprzednią wartość w warunku
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        aria-label={nazwaWartosci}
                        value={szkice[i] ?? (typeof c.value === "number" ? String(c.value) : "")}
                        onChange={(e) => {
                          const tekst = e.target.value;
                          setSzkice((s) => ({ ...s, [i]: tekst }));
                          const liczba = Math.round(Number(tekst));
                          if (tekst.trim() !== "" && Number.isFinite(liczba) && liczba >= 1) wpisz(i, { value: liczba });
                        }}
                        className={cn(FIELD, "min-w-0 flex-1 font-mono")}
                      />
                      <span className="flex-none text-[13px] whitespace-nowrap text-muted-foreground">dni</span>
                    </div>
                  ) : pole.type === "date" || pole.type === "renewal" ? (
                    <DatePicker
                      size="sm"
                      ariaLabel={nazwaWartosci}
                      today={today}
                      value={typeof c.value === "string" ? (c.value as IsoDate) : null}
                      onChange={(d) => zmien(i, { value: d ?? undefined })}
                    />
                  ) : pole.type === "number" || pole.type === "rating" || pole.type === "recurring" ? (
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <TextField
                          label={<span className="sr-only">{nazwaWartosci}</span>}
                          inputMode="decimal"
                          className="font-mono"
                          value={
                            szkice[i] ??
                            (typeof c.value === "number" ? String(c.value).replace(".", ",") : "")
                          }
                          onChange={(e) => {
                            const tekst = e.target.value;
                            setSzkice((s) => ({ ...s, [i]: tekst }));
                            const liczba = Number(tekst.trim().replace(",", "."));
                            wpisz(i, {
                              value: tekst.trim() !== "" && Number.isFinite(liczba) ? liczba : undefined,
                            });
                          }}
                        />
                      </div>
                      {/* Kwota cykliczna porównuje się na kwocie przeliczonej na miesiąc */}
                      {pole.type === "recurring" && (
                        <span className="flex-none text-[13px] whitespace-nowrap text-muted-foreground">zł / mies.</span>
                      )}
                    </div>
                  ) : (
                    <TextField
                      label={<span className="sr-only">{nazwaWartosci}</span>}
                      value={typeof c.value === "string" ? c.value : ""}
                      onChange={(e) => wpisz(i, { value: e.target.value })}
                    />
                  )}
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  icon
                  aria-label="Usuń warunek"
                  onClick={() => {
                    setSzkice({});
                    wyslij(filters.filter((_, j) => j !== i));
                  }}
                  className="max-[799px]:order-2 max-[799px]:h-11 max-[799px]:w-11"
                >
                  <X aria-hidden="true" className="size-4" />
                </Button>
              </div>
            );
          })}
        </div>

    </>
  );
  // Telefon: arkusz zamiast dymku
  if (telefon) {
    const wolneDoSortu = fields.filter((f) => !(sort ?? []).some((k) => k.field_id === f.id));
    return (
      <>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => onOpenChange(true)}
          className={cn(triggerClassName, "max-[799px]:h-11", open && "bg-accent")}
        >
          <ListFilter aria-hidden="true" className="size-4 flex-none opacity-80" />
          Filtr i sortowanie
        </button>
        <FormDialog
          open={open}
          onOpenChange={zmienOtwarcie}
          title="Filtr i widok"
          phoneHeader="actions"
          phoneCancel={{
            label: "Wyczyść",
            onClick: () => {
              setSzkice({});
              wyslij([]);
              // Makieta czyści też grupowanie
              if (group?.value) group.onChange(null);
            },
          }}
          phoneSubmit={
            <Button variant="primary" onClick={() => zmienOtwarcie(false)}>
              Gotowe
            </Button>
          }
        >
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Filtr</span>
              <StatusBadge tone="gray" className="font-mono">
                {shown} z {total} {total === 1 ? "wiersza" : "wierszy"}
              </StatusBadge>
            </div>
            {listaWarunkow}
            {warunki.length === 0 && (
              <p className="m-0 text-xs text-muted-foreground">Brak warunków. Tabela pokazuje wszystkie wiersze.</p>
            )}
            <Button onClick={() => dodaj(fields[0])} className="border-dashed shadow-none">
              <Plus aria-hidden="true" className="size-4" />
              Dodaj warunek
            </Button>
            <span className="text-xs text-muted-foreground">Filtr zmienia tabelę i sumy. Nie wpływa na kalendarz.</span>
          </div>
          {sort && onSortChange && (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">Sortowanie</span>
              {sort.length > 0 && (
                <Card className="overflow-hidden">
                  {sort.map((klucz, i) => {
                    const pole = fields.find((f) => f.id === klucz.field_id);
                    if (!pole) return null;
                    return (
                      <div key={klucz.field_id} className="m-row py-1.5">
                        <span className="min-w-0 flex-1 truncate">{pole.name}</span>
                        <div className="w-[200px] flex-none">
                          <Segment
                            ariaLabel={`Kierunek sortowania: ${pole.name}`}
                            value={klucz.dir}
                            options={[
                              { value: "asc", label: "Rosnąco" },
                              { value: "desc", label: "Malejąco" },
                            ]}
                            onChange={(dir) =>
                              onSortChange(sort.map((k, j) => (j === i ? { field_id: k.field_id, dir } : k)))
                            }
                          />
                        </div>
                        <Button
                          variant="ghost"
                          icon
                          aria-label={`Usuń sortowanie: ${pole.name}`}
                          onClick={() => onSortChange(sort.filter((_, j) => j !== i))}
                        >
                          <X aria-hidden="true" className="size-4" />
                        </Button>
                      </div>
                    );
                  })}
                </Card>
              )}
              {sort.length === 0 && <p className="m-0 text-xs text-muted-foreground">Wiersze w kolejności dodania.</p>}
              <Button
                disabled={wolneDoSortu.length === 0}
                onClick={() => onSortChange([...sort, { field_id: wolneDoSortu[0].id, dir: "asc" }])}
                className="border-dashed shadow-none"
              >
                <Plus aria-hidden="true" className="size-4" />
                Dodaj sortowanie
              </Button>
              {onSaveAsView && (
                <Button variant="ghost" onClick={zapiszJakoWidok} className="self-start px-1">
                  Zapisz jako widok
                </Button>
              )}
            </div>
          )}
          {group && (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">Grupuj według</span>
              <Card className="overflow-hidden">
                <div role="radiogroup" aria-label="Grupuj według">
                  {[{ id: null, label: "Bez grupowania", how: "" }, ...group.options].map((g) => {
                    // Grupowanie po ukrytej kolumnie: nic nie jest zaznaczone (jak w menu webu)
                    const wybrane = g.id === group.value;
                    return (
                      <button
                        key={g.id ?? "bez"}
                        type="button"
                        role="radio"
                        aria-checked={wybrane}
                        onClick={() => group.onChange(g.id)}
                        className="m-row flex min-h-11 w-full cursor-pointer items-center gap-3 border-x-0 border-t-0 bg-transparent text-left text-sm text-foreground outline-none focus-visible:shadow-focus-inset"
                      >
                        <span className="min-w-0 flex-1 truncate">{g.label}</span>
                        <span className="flex-none text-xs text-muted-foreground">{g.how}</span>
                        <span aria-hidden="true" className="w-4 flex-none text-right">{wybrane ? "✓" : ""}</span>
                      </button>
                    );
                  })}
                </div>
              </Card>
              <span className="text-xs text-muted-foreground">Grupować można po każdej kolumnie oprócz Sekretu. Ocena od najwyższej, data po miesiącach.</span>
            </div>
          )}
        </FormDialog>
      </>
    );
  }

  // Web: opcje pól wyboru; liczba w plakietce to odhaczone opcje plus pozostałe warunki
  const polaWyboru = fields.filter((f) => (f.type === "select" || f.type === "status") && f.config.options?.length);
  const liczba = warunki.reduce((n, { c }) => n + (c.op === "in" ? (Array.isArray(c.value) ? c.value.length : 0) : 1), 0);

  function przelacz(poleId: string, opcjaId: string) {
    const i = filters.findIndex((c) => c.field_id === poleId && c.op === "in");
    const obecne = i >= 0 && Array.isArray(filters[i].value) ? (filters[i].value as string[]) : [];
    const value = obecne.includes(opcjaId) ? obecne.filter((id) => id !== opcjaId) : [...obecne, opcjaId];
    const warunek: FilterCond = { field_id: poleId, op: "in", value };
    if (i < 0) wyslij([...filters, warunek]);
    else wyslij(value.length ? filters.map((c, j) => (j === i ? warunek : c)) : filters.filter((_, j) => j !== i));
  }

  return (
    <ActionPopover
      open={open}
      onOpenChange={zmienOtwarcie}
      align="end"
      ariaLabel="Filtr"
      // .pop.menu z makiety: 240 px, padding 4 px
      className="max-h-[var(--radix-popover-content-available-height)] w-[240px] overflow-y-auto p-1"
      trigger={
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          // Nazwa z liczbą (plakietka sama nie czyta się jako część nazwy)
          aria-label={liczba > 0 ? `Filtruj · ${liczba}` : undefined}
          // Otwarty filtr: tło jak aria-expanded na przycisku w makiecie (rgba(0,0,0,.04))
          className={cn(triggerClassName, open && "bg-accent")}
        >
          <Funnel aria-hidden="true" className="size-3.5 flex-none" />
          Filtruj
          {liczba > 0 && <span className={PLAKIETKA}>{liczba}</span>}
        </button>
      }
    >
      {polaWyboru.map((pole) => (
        <div key={pole.id} role="group" aria-label={pole.name}>
          <div className={MENU_LABEL}>{pole.name}</div>
          {pole.config.options!.map((o) => (
            <div key={o.id} className={MENU_ITEM}>
              <Checkbox
                checked={filters.some(
                  (c) => c.field_id === pole.id && c.op === "in" && Array.isArray(c.value) && c.value.includes(o.id),
                )}
                onChange={() => przelacz(pole.id, o.id)}
                label={<OptionBadge option={o} />}
              />
              <span className="ml-auto font-mono text-xs text-muted-foreground">
                {rows.filter((r) => r.values[pole.id] === o.id).length}
              </span>
            </div>
          ))}
        </div>
      ))}
      {polaWyboru.length === 0 && <p className="m-0 px-2 py-1.5 text-xs text-muted-foreground">Brak pól wyboru do filtrowania.</p>}
      <div className={MENU_SEPARATOR} />
      <div className="flex justify-between gap-1">
        <button type="button" onClick={() => wyslij([])} className={cn(MENU_ITEM, "w-auto text-muted-foreground")}>
          Wyczyść
        </button>
        {onSaveAsView && (
          <button type="button" onClick={zapiszJakoWidok} className={cn(MENU_ITEM, "w-auto")}>
            Zapisz jako widok
          </button>
        )}
      </div>
      <p className="m-0 mx-2 mt-1 mb-1.5 text-xs text-muted-foreground">Filtr zmienia tabelę i sumy. Nie wpływa na kalendarz.</p>
    </ActionPopover>
  );
}
