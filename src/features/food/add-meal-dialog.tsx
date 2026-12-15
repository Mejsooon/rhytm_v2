"use client";

// Okno „Dodaj posiłek” (CMNutritionAdd): przepis w porcjach albo produkt z całej biblioteki, makro na żywo
import { memo, useCallback, useDeferredValue, useMemo, useState } from "react";
import { Check, Minus, Plus, Search } from "lucide-react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FERR, FLD, LBL, SportDialog } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { AmountField, amountGrams, dec, fmt, mac, MAKRO, MealTile, measureHint, numer, portions, startAmount, type Amount } from "./food-ui";
import { plain } from "./library";
import { measureText } from "./measures";
import { entryValue, mealOf, MEALS, recipeMacro, type EntryOp, type FoodData, type FoodIndex, type Meal, type Product } from "./model";

const MAKS_TRAFIEN = 50;
type Rodzaj = "recipe" | "product";
type Pozycja = { id: string; name: string; opis: string; meal: Meal | null; szukane: string[] };

// Osobno, żeby pisanie w polach nie rysowało listy od nowa
const Lista = memo(function Lista({ label, trafienia, wybrana, onWybierz }: { label: string; trafienia: Pozycja[]; wybrana: string; onWybierz: (id: string) => void }) {
  return (
    <RadioGroupPrimitive.Root aria-label={label} value={wybrana} onValueChange={onWybierz} className="flex max-h-[216px] flex-none flex-col overflow-auto rounded-[6px] border border-black/10">
      {trafienia.slice(0, MAKS_TRAFIEN).map((p) => (
        <RadioGroupPrimitive.Item
          key={p.id}
          value={p.id}
          aria-label={p.name}
          className="group flex min-h-11 flex-none cursor-pointer items-center gap-2.5 border-t border-black/[.07] bg-white px-3 py-1 text-left outline-none first:border-t-0 hover:bg-[#fafafa] focus-visible:shadow-focus-inset data-[state=checked]:bg-[#f1f6f2] data-[state=checked]:shadow-[inset_3px_0_0_#3f7350]"
        >
          <MealTile meal={p.meal} />
          <span className="flex min-w-0 flex-1 flex-col leading-[18px]">
            <b title={p.name} className="truncate text-[13.5px] font-medium">
              {p.name}
            </b>
            <small className="truncate font-mono text-[11px] text-muted-foreground">{p.opis}</small>
          </span>
          <span
            aria-hidden="true"
            className="grid size-4 flex-none place-items-center rounded-[4px] border border-[#8a8a86] text-transparent group-data-[state=checked]:border-[#3f7350] group-data-[state=checked]:bg-[#3f7350] group-data-[state=checked]:text-white"
          >
            <Check className="size-2.5" strokeWidth={3.5} />
          </span>
        </RadioGroupPrimitive.Item>
      ))}
      {trafienia.length > MAKS_TRAFIEN && (
        <span className="border-t border-black/[.07] px-3 py-2 text-xs leading-4 text-muted-foreground">{`Widać ${MAKS_TRAFIEN} z ${trafienia.length}. Wpisz nazwę, żeby zawęzić listę.`}</span>
      )}
    </RadioGroupPrimitive.Root>
  );
});

export function AddMealDialog({
  data,
  library,
  index,
  need,
  left,
  start,
  onAdd,
  onClose,
}: {
  data: FoodData;
  library: Product[];
  index: FoodIndex;
  // Zapotrzebowanie dnia i ile z niego zostało po planie
  need: number;
  left: number;
  start: { meal: Meal; tab: Rodzaj };
  onAdd: (op: EntryOp, tekst: string) => void;
  onClose: () => void;
}) {
  const [meal, setMeal] = useState(start.meal);
  const [tab, setTab] = useState(start.tab);
  const [szukane, setSzukane] = useState("");
  const [wybrana, setWybrana] = useState("");
  const [porcje, setPorcje] = useState("1");
  const [ilosc, setIlosc] = useState<Amount>({ text: "100", inMeasure: false });
  const [proba, setProba] = useState(false);

  const przepisy = useMemo(
    () =>
      [...data.recipes]
        .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.cooked - a.cooked || a.name.localeCompare(b.name, "pl"))
        .map((r): Pozycja => {
          const m = recipeMacro(r, index.products);
          return {
            id: r.id,
            name: r.name,
            opis: `${fmt(m.kcal)} kcal · B ${mac(m.p)} · T ${mac(m.f)} · W ${mac(m.c)} / porcja`,
            meal: r.meal,
            szukane: [r.name, ...r.items.map((i) => index.products.get(i.productId)?.name ?? "")].map(plain),
          };
        }),
    [data.recipes, index],
  );
  const produkty = useMemo(
    () =>
      library.map(
        ({ id, name, unit, per100: m }): Pozycja => ({ id, name, opis: `${fmt(m.kcal)} kcal · B ${dec(m.p)} · T ${dec(m.f)} · W ${dec(m.c)} / 100 ${unit}`, meal: null, szukane: [plain(name)] }),
      ),
    [library],
  );
  const fraza = plain(useDeferredValue(szukane).trim());
  const trafienia = useMemo(() => {
    const lista = tab === "recipe" ? przepisy : produkty;
    if (!fraza) return lista;
    // Nazwy zaczynające się od frazy idą pierwsze
    const odPoczatku = (x: Pozycja) => Number(x.szukane[0].startsWith(fraza));
    return lista.filter((x) => x.szukane.some((s) => s.includes(fraza))).sort((a, b) => odPoczatku(b) - odPoczatku(a));
  }, [tab, przepisy, produkty, fraza]);
  const wybierz = useCallback(
    (id: string) => {
      setWybrana(id);
      const p = index.products.get(id);
      if (p) setIlosc(startAmount(p));
    },
    [index],
  );

  const produkt = tab === "product" ? index.products.get(wybrana) : undefined;
  const n = numer(porcje);
  const dobrePorcje = n !== null && n >= 0.5 && n <= 10 && Number.isInteger(n * 2) ? n : null;
  const gramy = produkt ? amountGrams(ilosc, produkt) : null;
  const qty = tab === "recipe" ? dobrePorcje : gramy;
  const measureQty = tab === "product" && ilosc.inMeasure ? numer(ilosc.text) : null;
  // Ten sam rachunek co na talerzu
  const podglad =
    wybrana && qty !== null
      ? entryValue(
          {
            id: "", date: data.today, meal, position: 0, recipeId: tab === "recipe" ? wybrana : null, productId: tab === "product" ? wybrana : null,
            qty, measureQty, status: "plan", eatenAt: null, snap: null, createdAt: "",
          },
          index,
        )
      : null;
  const zostanie = podglad && left - podglad.kcal;
  const godzina = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, data.clock);
  const krok = (o: number) => setPorcje(dec(Math.max(0.5, Math.min(10, (dobrePorcje ?? 1) + o))));

  function dodaj() {
    if (!podglad || zostanie === null || qty === null) return setProba(true);
    const co = !produkt ? `„${podglad.name}”` : `${podglad.name} ${measureQty !== null && produkt.measure ? measureText(measureQty, produkt.measure) : `${fmt(qty)} ${produkt.unit}`}`;
    onAdd(
      { op: "add", date: data.today, meal, ...(tab === "recipe" ? { recipeId: wybrana } : { productId: wybrana, measureQty }), qty },
      `${co} na ${mealOf(meal).acc} · ${zostanie >= 0 ? `zostanie ${fmt(zostanie)}` : `ponad o ${fmt(-zostanie)}`} kcal`,
    );
  }

  return (
    <SportDialog
      kk=":: odżywianie · nowa pozycja"
      title="Dodaj posiłek"
      description="Makro liczy się samo z przepisu albo produktu z Twojej bazy."
      className="w-[min(560px,calc(100vw-32px))]"
      pending={false}
      onClose={onClose}
      actions={
        <Button className="h-9 px-4 shadow-none" onClick={dodaj}>
          {`Dodaj na ${mealOf(meal).acc}`}
        </Button>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className={FLD}>
          <span className={LBL}>Posiłek</span>
          <ToggleGroup type="single" aria-label="Posiłek" value={meal} onValueChange={(v) => v && setMeal(v as Meal)} className={cn(SEG, "grid w-full grid-cols-4")}>
            {MEALS.map((m) => (
              <ToggleGroupItem key={m.key} value={m.key} className={cn(SEG_ITEM, "h-11 flex-col gap-0 text-sm leading-4")}>
                {m.label}
                <small className="font-mono text-[11px] leading-4 font-normal text-muted-foreground">{godzina(m.startMin)}</small>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v as Rodzaj);
            setWybrana("");
            setSzukane("");
            setProba(false);
          }}
        >
          <TabsList aria-label="Rodzaj pozycji" className="h-auto! justify-start gap-0.5 rounded-[9px] bg-[#f0f0f2]">
            {(
              [
                ["recipe", "Przepis", przepisy.length],
                ["product", "Produkt", produkty.length],
              ] as const
            ).map(([k, nazwa, ile]) => (
              <TabsTrigger
                key={k}
                value={k}
                aria-controls="nd-pozycje"
                className="h-7 flex-none cursor-pointer rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
              >
                {nazwa}
                <span className="font-mono text-[11px] text-muted-foreground">{ile}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div id="nd-pozycje" role="tabpanel" aria-label={tab === "recipe" ? "Przepis" : "Produkt"} className={FLD}>
          <label className="flex h-9 flex-none items-center gap-1.5 rounded-[6px] border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
            <Search aria-hidden="true" className="size-3.5 flex-none" />
            <input
              placeholder={tab === "recipe" ? "Szukaj przepisu lub składnika" : "Szukaj produktu"}
              aria-label={tab === "recipe" ? "Szukaj przepisu lub składnika" : "Szukaj produktu"}
              value={szukane}
              onChange={(e) => setSzukane(e.target.value)}
              className="w-full min-w-0 border-0 bg-transparent px-0.5 text-[13px] text-[#18181b] outline-none placeholder:text-muted-foreground"
            />
          </label>
          {trafienia.length > 0 ? (
            <Lista label={tab === "recipe" ? "Przepisy" : "Produkty"} trafienia={trafienia} wybrana={wybrana} onWybierz={wybierz} />
          ) : (
            <div className="rounded-[6px] border border-black/10 px-3 py-4 text-[13px] leading-5 text-muted-foreground">
              {fraza ? `Nic nie pasuje do „${szukane.trim()}”.` : "Nie masz jeszcze przepisów. Wybierz produkt albo dodaj przepis w widoku Przepisy."}
            </div>
          )}
          {proba && !wybrana && (
            <span role="alert" className={FERR}>
              {tab === "recipe" ? "Wybierz przepis z listy." : "Wybierz produkt z listy."}
            </span>
          )}
        </div>

        <div className={cn("grid items-start gap-4", tab === "recipe" ? "grid-cols-2" : "grid-cols-[minmax(0,1fr)_120px]")}>
          {tab === "recipe" ? (
            <div className={FLD}>
              <span className={LBL}>Porcje</span>
              <div className="flex items-center gap-1.5">
                <Button variant="outline" size="icon" aria-label="Mniej o pół porcji" className="border-black/10 bg-white" onClick={() => krok(-0.5)}>
                  <Minus aria-hidden="true" className="size-3.5" />
                </Button>
                <Input inputMode="decimal" aria-label="Porcje" aria-invalid={dobrePorcje === null} value={porcje} onChange={(e) => setPorcje(e.target.value)} className="h-9 w-[72px] text-center font-mono text-sm" />
                <Button variant="outline" size="icon" aria-label="Więcej o pół porcji" className="border-black/10 bg-white" onClick={() => krok(0.5)}>
                  <Plus aria-hidden="true" className="size-3.5" />
                </Button>
                <em className="text-[13px] text-[#52525b] not-italic">{dobrePorcje === null ? "porcji" : portions(dobrePorcje).split(" ")[1]}</em>
              </div>
              {dobrePorcje === null && (
                <span role="alert" className={FERR}>
                  Porcje od 0,5 do 10, co 0,5.
                </span>
              )}
            </div>
          ) : (
            <div className={FLD}>
              <span className={LBL}>Ilość</span>
              {produkt ? (
                <>
                  <div className="flex items-center gap-2">
                    <AmountField product={produkt} value={ilosc} onChange={setIlosc} label="Ilość" className={produkt.measure ? "w-[200px]" : "w-[110px]"} />
                    <span className="font-mono text-[11.5px] whitespace-nowrap text-muted-foreground">{!ilosc.inMeasure ? measureHint(produkt) : gramy !== null && `= ${dec(gramy)} ${produkt.unit}`}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(ilosc.inMeasure ? [0.5, 1, 2, 3] : [50, 100, 150, 200]).map((v) => (
                      <Button
                        key={v}
                        variant="outline"
                        aria-pressed={numer(ilosc.text) === v}
                        className="h-[30px] rounded-[6px] border-black/10 bg-white px-2 text-[13px] text-[#3f3f46] aria-pressed:border-[#18181b] aria-pressed:bg-[#18181b] aria-pressed:text-white"
                        onClick={() => setIlosc({ ...ilosc, text: dec(v) })}
                      >
                        {ilosc.inMeasure && produkt.measure ? measureText(v, produkt.measure) : `${v} ${produkt.unit}`}
                      </Button>
                    ))}
                  </div>
                  {gramy === null && (
                    <span role="alert" className={FERR}>
                      {ilosc.inMeasure ? `Wpisz ilość od 1 do 2000 ${produkt.unit} po przeliczeniu.` : `Wpisz od 1 do 2000 ${produkt.unit}.`}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-[13px] leading-9 text-muted-foreground">Najpierw wybierz produkt.</span>
              )}
            </div>
          )}
          <div className={FLD}>
            <span className={LBL}>Na</span>
            <span className="text-[13px] leading-9">{`${mealOf(meal).label.toLowerCase()}, ${godzina(mealOf(meal).startMin)}`}</span>
          </div>
        </div>

        <div aria-live="polite" className="flex flex-col gap-2 rounded-lg border border-black/[.07] bg-[#fafaf8] px-3.5 py-3">
          <div className="flex flex-wrap items-baseline gap-3.5 font-mono text-[12.5px] leading-5 whitespace-nowrap tabular-nums">
            <span className="text-[22px] leading-7 font-medium">
              {podglad ? fmt(podglad.kcal) : "—"}
              <small className="text-xs font-normal text-muted-foreground"> kcal</small>
            </span>
            {(
              [
                ["B", "p"],
                ["T", "f"],
                ["W", "c"],
              ] as const
            ).map(([litera, m]) => (
              <span key={m} className="inline-flex items-center gap-[5px]">
                <i aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: MAKRO[m] }} />
                {`${litera} ${podglad ? mac(podglad[m]) : "—"} g`}
              </span>
            ))}
          </div>
          <span className={cn("text-[13px] leading-5", zostanie === null ? "text-muted-foreground" : zostanie >= 0 ? "text-[#2f5239]" : "text-[#b42318]")}>
            {zostanie === null
              ? wybrana
                ? "Popraw ilość, żeby policzyć."
                : "Wybierz pozycję, żeby zobaczyć makro."
              : zostanie >= 0
                ? `Po dodaniu zostanie ${fmt(zostanie)} kcal z ${fmt(need)}.`
                : `Przekroczysz zapotrzebowanie o ${fmt(-zostanie)} kcal.`}
          </span>
        </div>
      </div>
    </SportDialog>
  );
}
