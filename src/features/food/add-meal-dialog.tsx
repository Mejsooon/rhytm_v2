"use client";

// "Dodaj posiłek" dialog (CMNutritionAdd) in two steps: what (a recipe or a product from the whole library) and how
// much, with live macro
import { memo, useCallback, useDeferredValue, useMemo, useState } from "react";
import { Check, Minus, Plus, Search } from "lucide-react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { StepDialog } from "@/components/step-dialog";
import { FERR, FLD, LBL } from "@/features/sport/sport-dialog";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { formatClockTime } from "@/lib/time/timezones";
import { cn } from "@/lib/utils";
import { AmountField, MealTile } from "./food-ui";
import { amountGrams, dec, fmt, mac, MACRO_COLORS, measureHint, parseNumber, portions, startAmount, type Amount } from "./format";
import { plain } from "./library";
import { measureText } from "./measures";
import { entryValue, mealOf, MEALS, recipeMacro, type EntryOp, type FoodData, type FoodIndex, type Meal, type Product } from "./model";

const MAX_HITS = 50;
type Kind = "recipe" | "product";
type Item = { id: string; name: string; description: string; meal: Meal | null; search: string[] };

// Separate, so typing in the fields does not redraw the list
const ResultList = memo(function ResultList({ label, hits, selected, onPick }: { label: string; hits: Item[]; selected: string; onPick: (id: string) => void }) {
  return (
    <RadioGroupPrimitive.Root data-results="" aria-label={label} value={selected} onValueChange={onPick} className="flex max-h-[216px] flex-none flex-col overflow-auto rounded-[6px] border border-black/10">
      {hits.slice(0, MAX_HITS).map((p) => (
        <RadioGroupPrimitive.Item
          key={p.id}
          value={p.id}
          data-step-focus={p.id === selected || undefined}
          aria-label={p.name}
          className="group flex min-h-11 flex-none cursor-pointer items-center gap-2.5 border-t border-black/[.07] bg-white px-3 py-1 text-left outline-none first:border-t-0 hover:bg-[#fafafa] focus-visible:shadow-focus-inset data-[state=checked]:bg-[#f1f6f2] data-[state=checked]:shadow-[inset_3px_0_0_#3f7350]"
        >
          <MealTile meal={p.meal} />
          <span className="flex min-w-0 flex-1 flex-col leading-[18px]">
            <b title={p.name} className="truncate text-[13.5px] font-medium">
              {p.name}
            </b>
            <small className="truncate font-mono text-xs text-muted-foreground">{p.description}</small>
          </span>
          <span
            aria-hidden="true"
            className="grid size-4 flex-none place-items-center rounded-[4px] border border-[#8a8a86] text-transparent group-data-[state=checked]:border-[#3f7350] group-data-[state=checked]:bg-[#3f7350] group-data-[state=checked]:text-white"
          >
            <Check className="size-2.5" strokeWidth={3.5} />
          </span>
        </RadioGroupPrimitive.Item>
      ))}
      {hits.length > MAX_HITS && (
        <span className="border-t border-black/[.07] px-3 py-2 text-xs leading-4 text-muted-foreground">{`Widać ${MAX_HITS} z ${hits.length}. Wpisz nazwę, żeby zawęzić listę.`}</span>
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
  // The day's need and how much of it is left after the plan
  need: number;
  left: number;
  start: { meal: Meal; tab: Kind };
  onAdd: (op: EntryOp, text: string) => void;
  onClose: () => void;
}) {
  const [meal, setMeal] = useState(start.meal);
  const [tab, setTab] = useState(start.tab);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [servings, setServings] = useState("1");
  const [amount, setAmount] = useState<Amount>({ text: "100", inMeasure: false });
  const [tried, setTried] = useState(false);
  const [step, setStep] = useState(1);

  const recipes = useMemo(
    () =>
      [...data.recipes]
        .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.cooked - a.cooked || a.name.localeCompare(b.name, "pl"))
        .map((r): Item => {
          const m = recipeMacro(r, index.products);
          return {
            id: r.id,
            name: r.name,
            description: `${fmt(m.kcal)} kcal · B ${mac(m.p)} · T ${mac(m.f)} · W ${mac(m.c)} / porcja`,
            meal: r.meal,
            search: [r.name, ...r.items.map((i) => index.products.get(i.productId)?.name ?? "")].map(plain),
          };
        }),
    [data.recipes, index],
  );
  const products = useMemo(
    () =>
      library.map(
        ({ id, name, unit, per100: m }): Item => ({ id, name, description: `${fmt(m.kcal)} kcal · B ${dec(m.p)} · T ${dec(m.f)} · W ${dec(m.c)} / 100 ${unit}`, meal: null, search: [plain(name)] }),
      ),
    [library],
  );
  const query = plain(useDeferredValue(search).trim());
  const hits = useMemo(() => {
    const list = tab === "recipe" ? recipes : products;
    if (!query) return list;
    // Names that start with the query come first
    const startsWithQuery = (x: Item) => Number(x.search[0].startsWith(query));
    return list.filter((x) => x.search.some((s) => s.includes(query))).sort((a, b) => startsWithQuery(b) - startsWithQuery(a));
  }, [tab, recipes, products, query]);
  const pick = useCallback(
    (id: string) => {
      setSelected(id);
      const p = index.products.get(id);
      if (p) setAmount(startAmount(p));
    },
    [index],
  );

  const product = tab === "product" ? index.products.get(selected) : undefined;
  const n = parseNumber(servings);
  const validServings = n !== null && n >= 0.5 && n <= 10 && Number.isInteger(n * 2) ? n : null;
  const grams = product ? amountGrams(amount, product) : null;
  const qty = tab === "recipe" ? validServings : grams;
  const measureQty = tab === "product" && amount.inMeasure ? parseNumber(amount.text) : null;
  // The same calculation as on the plate
  const preview =
    selected && qty !== null
      ? entryValue(
          {
            id: "", date: data.today, meal, position: 0, recipeId: tab === "recipe" ? selected : null, productId: tab === "product" ? selected : null,
            qty, measureQty, status: "plan", eatenAt: null, snap: null, createdAt: "",
          },
          index,
        )
      : null;
  const remaining = preview && left - preview.kcal;
  const time = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, data.clock);
  const stepBy = (o: number) => setServings(dec(Math.max(0.5, Math.min(10, (validServings ?? 1) + o))));

  function next() {
    if (!selected) return setTried(true);
    setTried(false);
    setStep(2);
  }
  function add() {
    if (!preview || remaining === null || qty === null) return setTried(true);
    const what = !product ? `„${preview.name}”` : `${preview.name} ${measureQty !== null && product.measure ? measureText(measureQty, product.measure) : `${fmt(qty)} ${product.unit}`}`;
    onAdd(
      { op: "add", date: data.today, meal, ...(tab === "recipe" ? { recipeId: selected } : { productId: selected, measureQty }), qty },
      `${what} na ${mealOf(meal).acc} · ${remaining >= 0 ? `zostanie ${fmt(remaining)}` : `ponad o ${fmt(-remaining)}`} kcal`,
    );
  }

  return (
    <StepDialog
      kick="posiłek"
      step={step}
      of={2}
      title={step === 1 ? "Co jesz?" : "Ile?"}
      crumbs={step === 1 ? [] : [preview?.name ?? (tab === "recipe" ? data.recipes.find((r) => r.id === selected)?.name : index.products.get(selected)?.name) ?? ""]}
      pending={false}
      onStep={setStep}
      onClose={onClose}
      actions={
        <Button className="h-9 px-4 shadow-none" onClick={step === 1 ? next : add}>
          {step === 1 ? "Dalej" : `Dodaj na ${mealOf(meal).acc}`}
        </Button>
      }
    >
      {step === 1 ? (
        <div
          className="flex flex-col gap-3.5"
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLElement && e.target.closest("[data-results]")) {
              e.preventDefault();
              next();
            }
          }}
        >
          <div className={FLD}>
            <span className={LBL}>Posiłek</span>
            <ToggleGroup type="single" aria-label="Posiłek" value={meal} onValueChange={(v) => v && setMeal(v as Meal)} className={cn(SEG, "grid w-full grid-cols-4")}>
              {MEALS.map((m) => (
                <ToggleGroupItem key={m.key} value={m.key} className={cn(SEG_ITEM, "h-11 flex-col gap-0 text-sm leading-4")}>
                  {m.label}
                  <small className="font-mono text-xs leading-4 font-normal text-muted-foreground">{time(m.startMin)}</small>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <Tabs
            value={tab}
            onValueChange={(v) => {
              setTab(v as Kind);
              setSelected("");
              setSearch("");
              setTried(false);
            }}
          >
            <TabsList aria-label="Rodzaj pozycji" className="h-auto! justify-start gap-0.5 rounded-[9px] bg-[#f0f0f2]">
              {(
                [
                  ["recipe", "Przepis", recipes.length],
                  ["product", "Produkt", products.length],
                ] as const
              ).map(([k, name, count]) => (
                <TabsTrigger
                  key={k}
                  value={k}
                  aria-controls="nd-items"
                  className="h-7 flex-none cursor-pointer rounded-[7px] border-0 px-2.5 py-0 text-[#52525b] data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,.08)]!"
                >
                  {name}
                  <span className="font-mono text-xs text-muted-foreground">{count}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <div id="nd-items" role="tabpanel" aria-label={tab === "recipe" ? "Przepis" : "Produkt"} className={FLD}>
            <label className="flex h-9 flex-none items-center gap-1.5 rounded-[6px] border border-black/10 bg-white px-2.5 text-muted-foreground shadow-xs focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.15)]">
              <Search aria-hidden="true" className="size-3.5 flex-none" />
              <input
                placeholder={tab === "recipe" ? "Szukaj przepisu lub składnika" : "Szukaj produktu"}
                aria-label={tab === "recipe" ? "Szukaj przepisu lub składnika" : "Szukaj produktu"}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full min-w-0 border-0 bg-transparent px-0.5 text-[13px] text-[#18181b] outline-none placeholder:text-muted-foreground"
              />
            </label>
            {hits.length > 0 ? (
              <ResultList label={tab === "recipe" ? "Przepisy" : "Produkty"} hits={hits} selected={selected} onPick={pick} />
            ) : (
              <div className="rounded-[6px] border border-black/10 px-3 py-4 text-[13px] leading-5 text-muted-foreground">
                {query ? `Nic nie pasuje do „${search.trim()}”.` : "Nie masz jeszcze przepisów. Wybierz produkt albo dodaj przepis w widoku Przepisy."}
              </div>
            )}
            {tried && !selected && (
              <span role="alert" className={FERR}>
                {tab === "recipe" ? "Wybierz przepis z listy." : "Wybierz produkt z listy."}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div
          className="flex flex-col gap-3.5"
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
              e.preventDefault();
              add();
            }
          }}
        >
          <div className={cn("grid items-start gap-4", tab === "recipe" ? "grid-cols-2" : "grid-cols-[minmax(0,1fr)_120px]")}>
            {tab === "recipe" ? (
              <div className={FLD}>
                <span className={LBL}>Porcje</span>
                <div className="flex items-center gap-1.5">
                  <Button variant="outline" size="icon" aria-label="Mniej o pół porcji" className="border-black/10 bg-white" onClick={() => stepBy(-0.5)}>
                    <Minus aria-hidden="true" className="size-3.5" />
                  </Button>
                  <Input data-step-focus inputMode="decimal" aria-label="Porcje" aria-invalid={validServings === null} value={servings} onChange={(e) => setServings(e.target.value)} className="h-9 w-[72px] text-center font-mono text-sm" />
                  <Button variant="outline" size="icon" aria-label="Więcej o pół porcji" className="border-black/10 bg-white" onClick={() => stepBy(0.5)}>
                    <Plus aria-hidden="true" className="size-3.5" />
                  </Button>
                  <em className="text-[13px] text-[#52525b] not-italic">{validServings === null ? "porcji" : portions(validServings).split(" ")[1]}</em>
                </div>
                {validServings === null && (
                  <span role="alert" className={FERR}>
                    Porcje od 0,5 do 10, co 0,5.
                  </span>
                )}
              </div>
            ) : (
              <div className={FLD}>
                <span className={LBL}>Ilość</span>
                {product ? (
                  <>
                    <div className="flex items-center gap-2">
                      <AmountField product={product} value={amount} onChange={setAmount} label="Ilość" className={product.measure ? "w-[200px]" : "w-[110px]"} />
                      <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{!amount.inMeasure ? measureHint(product) : grams !== null && `= ${dec(grams)} ${product.unit}`}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(amount.inMeasure ? [0.5, 1, 2, 3] : [50, 100, 150, 200]).map((v) => (
                        <Button
                          key={v}
                          variant="outline"
                          aria-pressed={parseNumber(amount.text) === v}
                          className="h-[30px] rounded-[6px] border-black/10 bg-white px-2 text-[13px] text-[#3f3f46] aria-pressed:border-[#18181b] aria-pressed:bg-[#18181b] aria-pressed:text-white"
                          onClick={() => setAmount({ ...amount, text: dec(v) })}
                        >
                          {amount.inMeasure && product.measure ? measureText(v, product.measure) : `${v} ${product.unit}`}
                        </Button>
                      ))}
                    </div>
                    {grams === null && (
                      <span role="alert" className={FERR}>
                        {amount.inMeasure ? `Wpisz ilość od 1 do 2000 ${product.unit} po przeliczeniu.` : `Wpisz od 1 do 2000 ${product.unit}.`}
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
              <span className="text-[13px] leading-9">{`${mealOf(meal).label.toLowerCase()}, ${time(mealOf(meal).startMin)}`}</span>
            </div>
          </div>

          <div aria-live="polite" className="flex flex-col gap-2 rounded-lg border border-black/[.07] bg-[#fafaf8] px-3.5 py-3">
            <div className="flex flex-wrap items-baseline gap-3.5 font-mono text-[12.5px] leading-5 whitespace-nowrap tabular-nums">
              <span className="text-[22px] leading-7 font-medium">
                {preview ? fmt(preview.kcal) : "—"}
                <small className="text-xs font-normal text-muted-foreground"> kcal</small>
              </span>
              {(
                [
                  ["B", "p"],
                  ["T", "f"],
                  ["W", "c"],
                ] as const
              ).map(([letter, m]) => (
                <span key={m} className="inline-flex items-center gap-[5px]">
                  <i aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: MACRO_COLORS[m] }} />
                  {`${letter} ${preview ? mac(preview[m]) : "—"} g`}
                </span>
              ))}
            </div>
            <span className={cn("text-[13px] leading-5", remaining === null ? "text-muted-foreground" : remaining >= 0 ? "text-[#2f5239]" : "text-[#b42318]")}>
              {remaining === null
                ? selected
                  ? "Popraw ilość, żeby policzyć."
                  : "Wybierz pozycję, żeby zobaczyć makro."
                : remaining >= 0
                  ? `Po dodaniu zostanie ${fmt(remaining)} kcal z ${fmt(need)}.`
                  : `Przekroczysz zapotrzebowanie o ${fmt(-remaining)} kcal.`}
            </span>
          </div>
        </div>
      )}
    </StepDialog>
  );
}
